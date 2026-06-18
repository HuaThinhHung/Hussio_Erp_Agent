/**
 * ============================================================
 * Storage Service — Snapshot dữ liệu theo ngày
 * ============================================================
 * Pivot không dùng API Q-ERP trả phí:
 *   - Mỗi ngày thu thập 1 lần (doanh thu từ Google Sheet + tồn kho từ scrape Q-ERP)
 *   - Gộp thành 1 snapshot JSON / ngày: backend/data/snapshots/YYYY-MM-DD.json
 *   - Dashboard + AI đọc snapshot (không cào lại web mỗi lần)
 * ============================================================
 */
import * as fs from 'fs/promises';
import * as path from 'path';

const DATA_DIR     = path.resolve(__dirname, '../../data');
const SNAPSHOT_DIR = path.join(DATA_DIR, 'snapshots');

// ─── Schema ───────────────────────────────────────────────

export interface RevenueChannelBreakdown {
  facebook: number;
  shopee:   number;
  tiktok:   number;
  web:      number;
  somi?:    number;   // doanh thu sơ mi (sản phẩm chủ lực)
}

export interface RevenueData {
  month:       string;   // "2026-05"
  targetGMV:   number;
  actualGMV:   number;
  pctTarget:   number;   // % đạt target
  byChannel:   RevenueChannelBreakdown;
  /** Doanh thu thực theo từng ngày trong tháng (nếu đọc được) */
  daily?:      Array<{ day: number; actual: number; target?: number }>;
  source:      'google_sheet';
  note?:       string;
}

/** Nhãn phân loại hàng tự động */
export type StockTag = 'hot' | 'new' | 'slow' | 'low' | 'normal';

export interface InventoryItem {
  productCode:    string;
  productName:    string;
  color?:         string;
  size?:          string;
  category?:      string;   // tên danh mục (từ /biz/sku_category/get_all)
  warehouseCode:  string;
  totalQty:       number;
  availableQty:   number;
  onwayQty:       number;
  frozenQty:      number;
  avgDailySales?: number;   // doanh số TB/ngày (30 ngày)
  sold30?:        number;   // số đã bán 30 ngày
  daysLeft?:      number;   // số ngày còn bán (saleDays)
  ageDays?:       number;   // tuổi tồn kho (ngày từ lần nhập đầu)
  costPrice?:     number;   // giá vốn 1 cái (VND)
  sellPrice?:     number;   // giá bán
  stockValue?:    number;   // giá trị tồn (vốn đọng, VND)
  performance?:   string;   // nhãn gốc Q-ERP: NEW_SELL / HOT_SELL / SLOW_SELL...
  tag?:           StockTag; // hot / new / slow / low / normal
}

export interface InventoryData {
  warehouseCode:  string;
  totalSkus:      number;
  totalQty:       number;
  totalAvailable: number;
  totalOnway:     number;
  totalStockValue: number;  // tổng giá trị tồn kho (VND)
  lowStockCount:  number;   // SKU sắp hết
  hotCount:       number;   // SKU bán chạy
  newCount:       number;   // SKU hàng mới
  slowCount:      number;   // SKU bán chậm / ế
  deadStockValue: number;   // giá trị tồn của hàng chậm (vốn đọng)
  categories?:    Record<string, string>; // map id → tên danh mục
  items:          InventoryItem[];
  source:         'qerp_scrape';
}

export interface CostData {
  month:       string;
  adsCost?:    number;   // chi phí quảng cáo
  cogs?:       number;   // giá vốn / nhập hàng
  operating?:  number;   // vận hành
  other?:      number;
  total?:      number;
  source:      'google_sheet' | 'qerp_scrape' | 'manual';
}

export interface AiAnalysis {
  summary:         string;
  restockSuggest:  string[];   // nên nhập SKU nào
  slowMovers:      string[];   // hàng chậm / nên né
  channelInsight:  string;     // kênh / chiến dịch hiệu quả
  generatedAt:     string;
}

/** 1 dòng xếp hạng shop (console/get/ranking/shop/data) */
export interface ShopRankRow {
  shopName:     string;
  sales:        number;
  adsCost?:     number;
  grossProfit?: number;
  platform?:    string;
  manager?:     string;
}

/**
 * Tổng quan kinh doanh — số TỔNG HỢP từ các endpoint console/* của Q-ERP
 * (Phase 2). Trường chuẩn hoá best-effort; `raw` giữ response gốc để hiển
 * thị fallback + tinh chỉnh ánh xạ.
 */
export interface BusinessOverview {
  scrapedAt:         string;
  revenueToday?:     number;   // doanh số hôm nay
  revenueYesterday?: number;   // doanh số hôm qua
  grossProfit?:      number;   // lãi gộp
  grossMarginPct?:   number;   // tỷ suất lãi gộp (%)
  revenueChainPct?:  number;   // so cùng kỳ / liền kề (%)
  adsCost?:          number;   // chi phí quảng cáo
  acosPct?:          number;   // ACOS (%)
  roas?:             number;   // doanh thu / chi phí ads
  backlog?:          { purchase?: number; cs?: number; payment?: number };
  orderExceptions?:  { lateDelivery?: number; shipError?: number; refund?: number; wmsError?: number };
  inventoryValue?:   number;   // tổng giá trị tồn (console)
  shopRanking?:      ShopRankRow[];
  capturedEndpoints: string[]; // các /biz/ path đã bắt được
  raw?:              Record<string, unknown>; // response gốc (console/* nhẹ)
  note?:             string;
}

// ─── Bộ não AI (Phase 7): bất thường + chẩn đoán + hành động ─────

/** 1 bất thường phát hiện được khi so lịch sử snapshot (anomalyService) */
export interface Anomaly {
  id:         string;                       // khoá gạn trùng (metric/sku + hướng)
  scope:      'kpi' | 'sku';
  metric:     string;                       // deadStockValue | lowStockCount | revenueDay | sku:available ...
  severity:   'high' | 'medium' | 'low';
  direction:  'up' | 'down';
  title:      string;
  detail:     string;
  value:      number;                       // giá trị hiện tại
  baseline:   number;                       // trung bình nền
  zScore?:    number;
  productCode?: string;
}

/** 1 việc nên làm hôm nay (brainService) */
export interface BrainAction {
  priority:   number;
  action:     string;
  why:        string;
  impact:     string;
}

/** Báo cáo "Bộ não AI" — chẩn đoán cross-module + hành động hôm nay */
export interface BrainReport {
  generatedAt:  string;
  dataAsOf:     string;            // ngày snapshot dùng để phân tích
  provider:     string;            // gemini | claude
  health:       'critical' | 'attention' | 'stable';
  diagnosis:    string;            // chẩn đoán gốc rễ (nối nhiều nguồn)
  anomalies:    Anomaly[];         // tín hiệu bất thường (tính bằng công thức)
  actionsToday: BrainAction[];     // việc nên làm, xếp theo tác động
  watchList:    string[];          // cần theo dõi
  kpi?: {
    stockValue: number; deadStockValue: number; lowStockCount: number;
    turnover: number; revenuePctTarget: number;
  };
}

export interface DaySnapshot {
  date:       string;   // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  scrapedAt:  string;   // ISO timestamp
  revenue?:   RevenueData;
  inventory?: InventoryData;
  business?:  BusinessOverview;  // tổng quan KD từ console/* (Phase 2)
  cost?:      CostData;
  ai?:        AiAnalysis;
  brain?:     BrainReport;       // bộ não AI (Phase 7)
  strategy?:  unknown;  // StrategyReport — import lazy để tránh circular
  /** Cờ cho biết phần nào thu thập thành công */
  collected:  { revenue: boolean; inventory: boolean; cost: boolean; business?: boolean };
}

// ─── Helpers ──────────────────────────────────────────────

/** Ngày hôm nay theo giờ VN (YYYY-MM-DD) */
export function todayVN(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
}

async function ensureDir(): Promise<void> {
  await fs.mkdir(SNAPSHOT_DIR, { recursive: true });
}

function snapshotPath(date: string): string {
  return path.join(SNAPSHOT_DIR, `${date}.json`);
}

// ─── Public API ───────────────────────────────────────────

/** Lưu (ghi đè) snapshot của 1 ngày */
export async function saveSnapshot(snap: DaySnapshot): Promise<void> {
  await ensureDir();
  await fs.writeFile(snapshotPath(snap.date), JSON.stringify(snap, null, 2), 'utf8');
}

/** Đọc snapshot 1 ngày (null nếu chưa có) */
export async function getSnapshot(date: string): Promise<DaySnapshot | null> {
  try {
    const raw = await fs.readFile(snapshotPath(date), 'utf8');
    return JSON.parse(raw) as DaySnapshot;
  } catch {
    return null;
  }
}

/** Danh sách ngày đã có snapshot (mới → cũ) */
export async function listSnapshotDates(): Promise<string[]> {
  try {
    await ensureDir();
    const files = await fs.readdir(SNAPSHOT_DIR);
    return files
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort((a, b) => b.localeCompare(a));
  } catch {
    return [];
  }
}

/** Snapshot mới nhất hiện có */
export async function getLatestSnapshot(): Promise<DaySnapshot | null> {
  const dates = await listSnapshotDates();
  if (dates.length === 0) return null;
  return getSnapshot(dates[0]);
}

/** Snapshot mới nhất CÓ tồn kho THẬT (>0 SKU) — bỏ qua ngày chỉ có doanh thu / scrape lỗi rỗng */
export async function getLatestInventorySnapshot(): Promise<DaySnapshot | null> {
  const dates = await listSnapshotDates(); // mới → cũ
  for (const d of dates) {
    const s = await getSnapshot(d);
    if (s?.inventory && s.inventory.totalSkus > 0) return s;
  }
  return null;
}

/** Snapshot mới nhất CÓ tổng quan kinh doanh (console/*) */
export async function getLatestBusinessSnapshot(): Promise<DaySnapshot | null> {
  const dates = await listSnapshotDates(); // mới → cũ
  for (const d of dates) {
    const s = await getSnapshot(d);
    if (s?.business && (s.business.capturedEndpoints?.length ?? 0) > 0) return s;
  }
  return null;
}

/** Snapshot mới nhất CÓ báo cáo Bộ não AI */
export async function getLatestBrainSnapshot(): Promise<DaySnapshot | null> {
  const dates = await listSnapshotDates();
  for (const d of dates) {
    const s = await getSnapshot(d);
    if (s?.brain) return s;
  }
  return null;
}

/** Lấy N snapshot gần nhất (cũ → mới) để vẽ xu hướng */
export async function getRecentSnapshots(days = 30): Promise<DaySnapshot[]> {
  const dates = (await listSnapshotDates()).slice(0, days).reverse();
  const snaps: DaySnapshot[] = [];
  for (const d of dates) {
    const s = await getSnapshot(d);
    if (s) snaps.push(s);
  }
  return snaps;
}

// ─── Snapshot cleanup ────────────────────────────────

/** Xoá snapshot cũ hơn retainDays ngày. Trả về số file đã xoá */
export async function cleanOldSnapshots(retainDays = 90): Promise<number> {
  const dates = await listSnapshotDates();
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - retainDays);
  const cutoff = cutoffDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  let count = 0;
  for (const d of dates) {
    if (d < cutoff) {
      try { await fs.unlink(snapshotPath(d)); count++; } catch { /* ignore */ }
    }
  }
  return count;
}

// ─── Scrape Log ───────────────────────────────────────

const SCRAPE_LOG_PATH = path.join(DATA_DIR, 'scrape-log.json');
const MAX_LOG_ENTRIES = 100;

export interface ScrapeLogEntry {
  ts:       string;    // ISO timestamp
  date:     string;    // YYYY-MM-DD
  success:  boolean;
  skuCount: number;
  errors:   string[];
  durationMs?: number;
}

export async function appendScrapeLog(entry: ScrapeLogEntry): Promise<void> {
  let entries: ScrapeLogEntry[] = [];
  try {
    const raw = await fs.readFile(SCRAPE_LOG_PATH, 'utf8');
    entries = JSON.parse(raw) as ScrapeLogEntry[];
  } catch { /* first run */ }
  entries.unshift(entry);
  if (entries.length > MAX_LOG_ENTRIES) entries.length = MAX_LOG_ENTRIES;
  await fs.writeFile(SCRAPE_LOG_PATH, JSON.stringify(entries, null, 2), 'utf8');
}

export async function getScrapeLog(n = 20): Promise<ScrapeLogEntry[]> {
  try {
    const raw = await fs.readFile(SCRAPE_LOG_PATH, 'utf8');
    const entries = JSON.parse(raw) as ScrapeLogEntry[];
    return entries.slice(0, n);
  } catch { return []; }
}

// Nối tiếp MỌI lần ghi snapshot ngày: read-modify-write phải tuần tự, nếu không
// 2 lệnh patch song song (cron quét × route /brain, /collect…) sẽ đọc cùng bản cũ
// rồi ghi đè nhau → mất field. Hàng đợi promise đảm bảo tuần tự trong tiến trình.
let snapshotWriteChain: Promise<unknown> = Promise.resolve();

/** Cập nhật từng phần snapshot ngày hôm nay (merge, không xoá phần khác) — an toàn đồng thời */
export async function patchTodaySnapshot(patch: Partial<DaySnapshot>): Promise<DaySnapshot> {
  const run = snapshotWriteChain.then(async () => {
    const date = todayVN();
    const existing = (await getSnapshot(date)) ?? {
      date,
      scrapedAt: new Date().toISOString(),
      collected: { revenue: false, inventory: false, cost: false },
    };
    const merged: DaySnapshot = {
      ...existing,
      ...patch,
      date,
      scrapedAt: new Date().toISOString(),
      collected: { ...existing.collected, ...(patch.collected ?? {}) },
    };
    await saveSnapshot(merged);
    return merged;
  });
  snapshotWriteChain = run.then(() => undefined, () => undefined);
  return run;
}
