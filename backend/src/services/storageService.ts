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

export interface DaySnapshot {
  date:       string;   // YYYY-MM-DD (Asia/Ho_Chi_Minh)
  scrapedAt:  string;   // ISO timestamp
  revenue?:   RevenueData;
  inventory?: InventoryData;
  cost?:      CostData;
  ai?:        AiAnalysis;
  /** Cờ cho biết phần nào thu thập thành công */
  collected:  { revenue: boolean; inventory: boolean; cost: boolean };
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

/** Cập nhật từng phần snapshot ngày hôm nay (merge, không xoá phần khác) */
export async function patchTodaySnapshot(patch: Partial<DaySnapshot>): Promise<DaySnapshot> {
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
}
