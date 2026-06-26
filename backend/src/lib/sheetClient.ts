/**
 * ============================================================
 * Google Sheet Client — CHỈ ĐỌC (READ-ONLY tuyệt đối)
 * ============================================================
 * Ràng buộc của Hưng: KHÔNG được động vào file Google Sheet.
 *
 * Cách dùng: endpoint "gviz/tq?tqx=out:csv" của Google Sheets — đây là
 * bản XUẤT (export) chỉ đọc qua HTTP GET. Không có bất kỳ API ghi nào ở đây,
 * KHÔNG THỂ sửa/xoá nội dung file gốc. Nhân viên vẫn cập nhật sheet bình thường.
 *
 * Yêu cầu: Sheet để chế độ "Bất kỳ ai có đường liên kết → Người xem".
 * (Nếu muốn giữ private hoàn toàn → chuyển sang Sheets API + service account Viewer.)
 * ============================================================
 */
import axios from 'axios';
import { logger } from './logger';
import { RevenueData, RevenueChannelBreakdown } from '../services/storageService';

const SHEET_ID = process.env.GOOGLE_SHEET_ID || '18HrC7Vc6t2TNyCHHoMph1JBxBy-xBg8I-_woB9Vzy18';

// ─── Tự chọn tab doanh thu theo tháng hiện tại ────────────
// Mỗi tháng 1 tab. Khi sang tháng mới, dashboard tự đọc đúng tab (không cần sửa code).
const DEFAULT_MONTH_GIDS: Record<string, string> = {
  '4': '18184637',     // T4-2026
  '5': '422540415',    // T5-2026
  '6': '2088378523',   // GMV T6-2026
};

/** Tháng hiện tại theo giờ VN (1..12) */
function vnMonthNow(): number {
  return parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
}

/** Map tháng→gid (gộp default + override JSON từ env GOOGLE_SHEET_MONTH_GIDS) */
function monthGidMap(): Record<string, string> {
  try {
    if (process.env.GOOGLE_SHEET_MONTH_GIDS) {
      return { ...DEFAULT_MONTH_GIDS, ...JSON.parse(process.env.GOOGLE_SHEET_MONTH_GIDS) };
    }
  } catch { /* JSON env lỗi → dùng default */ }
  return DEFAULT_MONTH_GIDS;
}

/** gid tab doanh thu của tháng VN hiện tại (fallback env REVENUE_GID rồi T5) */
export function currentRevenueGid(): string {
  return monthGidMap()[String(vnMonthNow())] || process.env.GOOGLE_SHEET_REVENUE_GID || '422540415';
}

/** Nhãn tháng hiện tại, vd "T6-2026" */
export function currentMonthLabel(): string {
  return `T${vnMonthNow()}-2026`;
}

// ─── CSV fetch & parse ────────────────────────────────────

/** Lấy 1 tab dạng CSV. Có thể chỉ định theo gid HOẶC theo tên tab. */
export async function fetchSheetCsv(opts: { gid?: string; sheetName?: string } = {}): Promise<string[][]> {
  const params = new URLSearchParams({ tqx: 'out:csv' });
  if (opts.gid)       params.set('gid', opts.gid);
  if (opts.sheetName) params.set('sheet', opts.sheetName);
  params.set('_cb', Date.now().toString()); // cache-bust → luôn lấy số mới nhất (realtime)

  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?${params.toString()}`;
  const res = await axios.get<string>(url, {
    timeout: 20000,
    responseType: 'text',
    headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
  });

  // Nếu chưa bật link-view, Google trả HTML đăng nhập thay vì CSV
  if (typeof res.data === 'string' && res.data.trimStart().startsWith('<')) {
    throw new Error('Sheet chưa ở chế độ "Bất kỳ ai có link → Người xem" (Google trả HTML, không phải CSV).');
  }
  return parseCsv(res.data);
}

/** Parser CSV chuẩn (xử lý dấu phẩy/xuống dòng trong ngoặc kép) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (c === '\r') { /* skip */ }
      else field += c;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

/** "4.880.591.674 đ" | "₫1,500,000" | "79.35%" → number */
export function parseVndNumber(raw: string): number {
  if (!raw) return 0;
  let s = String(raw).trim();
  const isPercent = s.includes('%');
  // bỏ ký hiệu tiền & khoảng trắng
  s = s.replace(/[₫đ%\s]/gi, '');
  if (!s) return 0;
  // VN thường dùng '.' ngăn nghìn và ',' thập phân; cũng gặp ',' ngăn nghìn.
  // Heuristic: nếu có cả '.' và ',', ký tự xuất hiện SAU cùng là dấu thập phân.
  if (s.includes('.') && s.includes(',')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    // chỉ có ',': coi là thập phân khi 1 dấu phẩy + 1-2 chữ số sau (34,0%),
    // hoặc khi là % / dạng 0,xxx (luôn là phần thập phân). Ngược lại → ngăn nghìn.
    const parts = s.split(',');
    if (parts.length === 2 && (parts[1].length <= 2 || isPercent || parts[0] === '0')) s = parts.join('.');
    else s = s.replace(/,/g, '');
  } else {
    // chỉ có '.': bỏ khi là dấu ngăn nghìn (nhiều nhóm 3, hoặc 1 nhóm 3 chữ số).
    // NHƯNG % và số thập phân dạng 0.xxx LUÔN là phần thập phân → KHÔNG gộp
    // (tránh biến "1.234%"→1234 hay "0.085"→85).
    const parts = s.split('.');
    const looksThousand = parts.length > 2 || (parts.length === 2 && parts[1].length === 3);
    if (looksThousand && !isPercent && parts[0] !== '0') s = parts.join('');
  }
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return isPercent ? n : n;
}

// ─── Trích doanh thu từ grid (heuristic, có fallback) ─────

/** % đầu tiên xuất hiện (theo thứ tự đọc) trong vùng tổng quan đầu sheet */
function firstPercent(grid: string[][]): number | null {
  for (let r = 0; r < Math.min(grid.length, 6); r++) {
    for (const cell of grid[r]) {
      if (cell && cell.includes('%')) {
        const v = parseVndNumber(cell);
        if (v > 0) return v;
      }
    }
  }
  return null;
}

/**
 * Target & Actual GMV — layout HUSSIO để 2 số tiền lớn cạnh nhau ở vùng đầu
 * (label là ô gộp nên gviz bỏ text → phải đọc theo vị trí số).
 * Tìm row đầu tiên có ≥2 ô tiền ≥ 1 triệu; số đầu = Target, số kế = Actual.
 */
function extractTargetActual(grid: string[][]): { targetGMV: number; actualGMV: number } {
  for (let r = 0; r < Math.min(grid.length, 8); r++) {
    const nums = grid[r]
      .map((c) => parseVndNumber(c))
      .filter((n) => n >= 1_000_000);
    if (nums.length >= 2) {
      // Đọc theo VỊ TRÍ như layout mô tả: số đầu = Target, số kế = Actual.
      // KHÔNG dùng Math.max — sẽ ĐẢO target/actual khi doanh thu VƯỢT mục tiêu.
      const [targetGMV, actualGMV] = nums;
      return { targetGMV, actualGMV };
    }
  }
  return { targetGMV: 0, actualGMV: 0 };
}

/**
 * Đọc doanh thu 1 tab tháng (vd "T5- 2026").
 * Trích các chỉ số tổng quan; nếu layout đổi vẫn trả phần đọc được + note.
 */
export async function fetchRevenue(opts: { gid?: string; sheetName?: string; month?: string } = {}): Promise<RevenueData> {
  // Không chỉ định gid/sheetName → tự dùng tab của tháng hiện tại
  const gid = opts.gid || (opts.sheetName ? undefined : currentRevenueGid());
  const grid = await fetchSheetCsv({ gid, sheetName: opts.sheetName });

  const { targetGMV, actualGMV: actualOverview } = extractTargetActual(grid);

  // Doanh thu theo kênh + theo ngày (header kênh là ô gộp → đọc theo vị trí cột)
  const { byChannel, daily } = extractChannelsAndDaily(grid);

  // Tổng doanh thu PHẢI gồm ĐỦ mọi kênh, kể cả Sỉ (somi).
  // Ô "actual" ở vùng tổng quan đôi khi chỉ cộng 4 kênh (bỏ Sỉ) → ưu tiên tổng các kênh nếu lớn hơn.
  const channelSum =
    (byChannel.facebook || 0) + (byChannel.shopee || 0) +
    (byChannel.tiktok || 0) + (byChannel.web || 0) + (byChannel.somi || 0);
  const actualGMV = Math.max(actualOverview, channelSum);
  const pctTarget = targetGMV > 0 ? Math.round((actualGMV / targetGMV) * 1000) / 10 : 0;

  return {
    month:     opts.month || opts.sheetName || currentMonthLabel(),
    targetGMV,
    actualGMV,
    pctTarget,
    byChannel,
    daily,
    source:    'google_sheet',
    note:      targetGMV === 0 && actualGMV === 0 ? 'Không trích được số tổng quan — kiểm tra layout tab.' : undefined,
  };
}

/**
 * Layout HUSSIO (từ row dữ liệu): [tuần][ngày] | TARGET(fb,shopee,tiktok,web,tổng) | (trống) | REALTIME(fb,shopee,tiktok,web,sơmi,tổng) | (trống) | %
 * Tìm "cột ngày" (chuỗi 1..31) rồi offset cố định cho khối REALTIME.
 */
function extractChannelsAndDaily(grid: string[][]): {
  byChannel: RevenueChannelBreakdown;
  daily: Array<{ day: number; actual: number; target?: number }>;
} {
  const byChannel: RevenueChannelBreakdown = { facebook: 0, shopee: 0, tiktok: 0, web: 0, somi: 0 };
  const daily: Array<{ day: number; actual: number; target?: number }> = [];

  // Tìm cột ngày: cột có nhiều ô là số nguyên 1..31
  let dayCol = -1, bestHits = 0;
  for (let c = 0; c < 4; c++) {
    let hits = 0;
    for (let r = 4; r < grid.length; r++) {
      const v = parseInt((grid[r]?.[c] || '').trim(), 10);
      if (v >= 1 && v <= 31 && String(v) === (grid[r][c] || '').trim()) hits++;
    }
    if (hits > bestHits) { bestHits = hits; dayCol = c; }
  }
  if (dayCol === -1 || bestHits < 10) return { byChannel, daily };

  const fb = dayCol + 7, sp = dayCol + 8, tt = dayCol + 9, web = dayCol + 10, somi = dayCol + 11;
  const tongRealtime = dayCol + 12, tongTarget = dayCol + 5;

  for (let r = 4; r < grid.length; r++) {
    const day = parseInt((grid[r]?.[dayCol] || '').trim(), 10);
    if (!(day >= 1 && day <= 31)) continue;
    byChannel.facebook += parseVndNumber(grid[r][fb]);
    byChannel.shopee   += parseVndNumber(grid[r][sp]);
    byChannel.tiktok   += parseVndNumber(grid[r][tt]);
    byChannel.web      += parseVndNumber(grid[r][web]);
    byChannel.somi!    += parseVndNumber(grid[r][somi]);
    daily.push({
      day,
      // Cột "tổng ngày" của sheet KHÔNG gồm Sỉ → cộng thêm cột Sỉ để khớp tổng 5 kênh
      actual: parseVndNumber(grid[r][tongRealtime]) + parseVndNumber(grid[r][somi]),
      target: parseVndNumber(grid[r][tongTarget]) || undefined,
    });
  }
  return { byChannel, daily };
}

// ─── CHI PHÍ theo kênh (tab "Target 2026") ───────────────
// Sheet lưu chi phí dạng TỶ LỆ % theo tháng: mỗi kênh có 2 dòng liên tiếp
// [Chi phí hàng hoá (giá vốn) %] rồi [Chi phí bán hàng %]. Cột = số tháng (T2→col2...T12→col12).
const COST_GID = process.env.GOOGLE_SHEET_COST_GID || '518534495';

export interface ChannelCostRate { cpbhPct: number; cphhPct: number }
export interface CostRates {
  month:    number;
  facebook: ChannelCostRate;
  tiktok:   ChannelCostRate;
  shopee:   ChannelCostRate;
  somi:     ChannelCostRate;   // Sỉ (bán buôn)
  web:      ChannelCostRate;   // Web hussio
}

// Sỉ & Web CHƯA có dòng định mức trong sheet "Target 2026" → dùng tỷ lệ ƯỚC LƯỢNG.
// Chỉnh nhanh qua .env (PL_SOMI_COGS_PCT / PL_SOMI_SELL_PCT / PL_WEB_COGS_PCT / PL_WEB_SELL_PCT)
// khi có số thật từ kế toán — KHÔNG cần sửa code. Mặc định: Sỉ 65/5, Web 34/30.
const pctEnv = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
const SOMI_RATE: ChannelCostRate = { cphhPct: pctEnv(process.env.PL_SOMI_COGS_PCT, 65), cpbhPct: pctEnv(process.env.PL_SOMI_SELL_PCT, 5) };
const WEB_RATE:  ChannelCostRate = { cphhPct: pctEnv(process.env.PL_WEB_COGS_PCT, 34),  cpbhPct: pctEnv(process.env.PL_WEB_SELL_PCT, 30) };

export async function fetchCostRates(monthNum: number): Promise<CostRates> {
  const grid = await fetchSheetCsv({ gid: COST_GID });
  const col  = monthNum; // T2→col2 ... T12→col12
  const norm = (x: string) => (x || '').toLowerCase();

  let costStart = grid.findIndex((r) => (r[1] || r[0] || '').toUpperCase().includes('CHI PHÍ'));
  if (costStart < 0) costStart = 0;

  const rateFor = (keys: string[]): ChannelCostRate => {
    const rows: number[] = [];
    for (let r = costStart; r < grid.length && rows.length < 2; r++) {
      const label = norm(grid[r][1]);
      const isCostLine = label.includes('chi phí') || label.includes('hàng ho') || label.includes('bán hàng');
      if (isCostLine && keys.some((k) => label.includes(k))) rows.push(r);
    }
    // dòng đầu = chi phí hàng hoá (giá vốn), dòng sau = chi phí bán hàng
    return {
      cphhPct: rows[0] != null ? parseVndNumber(grid[rows[0]][col]) : 0,
      cpbhPct: rows[1] != null ? parseVndNumber(grid[rows[1]][col]) : 0,
    };
  };

  return {
    month:    monthNum,
    facebook: rateFor(['social', 'facebook']),
    tiktok:   rateFor(['tiktok']),
    shopee:   rateFor(['shopee']),
    somi:     SOMI_RATE,   // ước lượng (env-override)
    web:      WEB_RATE,    // ước lượng (env-override)
  };
}

export interface ChannelPL {
  channel:   string;
  revenue:   number;
  cogs:      number;   // giá vốn (chi phí hàng hoá)
  sellCost:  number;   // chi phí bán hàng
  totalCost: number;
  profit:    number;   // lợi nhuận gộp tạm tính
  marginPct: number;   // biên lợi nhuận %
  estimated?: boolean; // true = định mức chi phí ƯỚC LƯỢNG (Sỉ/Web), chưa có số thật trong sheet
}

export interface ProfitLoss {
  month:     number;
  channels:  ChannelPL[];
  totals:    Omit<ChannelPL, 'channel' | 'marginPct'> & { marginPct: number };
  note:      string;
}

/** Gộp doanh thu thực (theo kênh) × tỷ lệ chi phí → lời/lỗ từng kênh */
export async function computeProfitLoss(opts: { revenueGid?: string; monthNum: number }): Promise<ProfitLoss> {
  const [revenue, rates] = await Promise.all([
    fetchRevenue({ gid: opts.revenueGid }),
    fetchCostRates(opts.monthNum),
  ]);

  const mk = (channel: string, revenue: number, rate: ChannelCostRate, estimated = false): ChannelPL => {
    const cogs      = Math.round(revenue * rate.cphhPct / 100);
    const sellCost  = Math.round(revenue * rate.cpbhPct / 100);
    const totalCost = cogs + sellCost;
    const profit    = revenue - totalCost;
    return {
      channel, revenue, cogs, sellCost, totalCost, profit,
      marginPct: revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0,
      estimated,
    };
  };

  const channels: ChannelPL[] = [
    mk('Facebook', revenue.byChannel.facebook, rates.facebook),
    mk('Shopee',   revenue.byChannel.shopee,   rates.shopee),
    mk('TikTok',   revenue.byChannel.tiktok,   rates.tiktok),
    // Sỉ + Web: định mức ƯỚC LƯỢNG (chưa có trong sheet) → đánh dấu estimated để hiển thị rõ.
    mk('Sỉ',  revenue.byChannel.somi || 0, rates.somi, true),
    mk('Web', revenue.byChannel.web  || 0, rates.web,  true),
  ];

  const sum = (f: (c: ChannelPL) => number) => channels.reduce((s, c) => s + f(c), 0);
  const tRev = sum((c) => c.revenue), tCost = sum((c) => c.totalCost), tProfit = tRev - tCost;

  return {
    month:    opts.monthNum,
    channels,
    totals: {
      revenue: tRev, cogs: sum((c) => c.cogs), sellCost: sum((c) => c.sellCost),
      totalCost: tCost, profit: tProfit,
      marginPct: tRev > 0 ? Math.round((tProfit / tRev) * 1000) / 10 : 0,
    },
    note: `Chi phí tạm tính = tỷ lệ % × doanh thu thực mỗi kênh. FB/Shopee/TikTok lấy từ sheet Target 2026. `
      + `Sỉ (giá vốn ${SOMI_RATE.cphhPct}% + bán hàng ${SOMI_RATE.cpbhPct}%) & Web (${WEB_RATE.cphhPct}% + ${WEB_RATE.cpbhPct}%) `
      + `dùng tỷ lệ ƯỚC LƯỢNG — nên xác nhận lại với kế toán.`,
  };
}

// ─── Xu hướng nhiều tháng + so cùng kỳ năm ngoái (YoY) ────
const TARGET_2026_GID = process.env.GOOGLE_SHEET_COST_GID || '518534495';   // tab "Target 2026" (target + actual mỗi tháng)
const RESULT_2025_GID = process.env.GOOGLE_SHEET_2025_GID || '604124639';   // tab "Kết quả 2025"

export interface MonthlyTrendPoint {
  month:      number;       // 2..12
  target2026: number;
  actual2026: number;
  actual2025: number;
  growthYoY:  number | null;  // % tăng trưởng so cùng kỳ 2025
  pctTarget:  number;         // % đạt mục tiêu 2026
}

/**
 * Đọc xu hướng doanh thu theo tháng:
 *  - 2026: tab Target 2026 (col1=tháng, col2=mục tiêu, col3=kết quả thực)
 *  - 2025: tab Kết quả 2025 (col1=tháng, col4=kết quả thực)
 */
export async function fetchMonthlyTrend(): Promise<MonthlyTrendPoint[]> {
  const [t2026, r2025] = await Promise.all([
    fetchSheetCsv({ gid: TARGET_2026_GID }),
    fetchSheetCsv({ gid: RESULT_2025_GID }),
  ]);

  // Map actual 2025 theo tháng (col1 = tháng, col4 = kết quả)
  const map2025 = new Map<number, number>();
  for (const row of r2025) {
    const mo = parseInt((row[1] || '').trim(), 10);
    if (mo >= 1 && mo <= 12) map2025.set(mo, parseVndNumber(row[4]));
  }

  const out: MonthlyTrendPoint[] = [];
  for (const row of t2026) {
    const mo = parseInt((row[1] || '').trim(), 10);
    if (!(mo >= 2 && mo <= 12)) continue;        // 2026 chạy T2..T12
    const target2026 = parseVndNumber(row[2]);
    const actual2026 = parseVndNumber(row[3]);
    if (target2026 === 0 && actual2026 === 0) continue;
    const actual2025 = map2025.get(mo) ?? 0;
    const growthYoY  = (actual2025 > 0 && actual2026 > 0)
      ? Math.round(((actual2026 - actual2025) / actual2025) * 1000) / 10
      : null;
    const pctTarget  = target2026 > 0 ? Math.round((actual2026 / target2026) * 1000) / 10 : 0;
    out.push({ month: mo, target2026, actual2026, actual2025, growthYoY, pctTarget });
  }
  return out;
}

/** Danh sách tab (gid + tên) — đọc từ trang HTML metadata (read-only) */
export async function listSheetTabs(): Promise<Array<{ name: string; gid: string }>> {
  const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/htmlview`;
  try {
    const res = await axios.get<string>(url, { timeout: 20000, responseType: 'text' });
    const tabs: Array<{ name: string; gid: string }> = [];
    const re = /\{"name":"([^"]+)"[^}]*?"gid":"?(\d+)"?/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(res.data)) !== null) tabs.push({ name: m[1], gid: m[2] });
    return tabs;
  } catch (e) {
    logger.warn('[Sheet] Không liệt kê được tab:', (e as Error).message);
    return [];
  }
}

/**
 * Lấy dữ liệu của 1 tab bất kỳ theo tên tab bằng cách tra cứu gid tự động.
 * Thích hợp để cào các tab "Vận hành", "Nội dung", "Chi phí" do sếp hoặc nhân viên tạo.
 */
export async function fetchSheetDataByName(sheetName: string): Promise<string[][]> {
  const tabs = await listSheetTabs();
  const found = tabs.find(t => t.name.toLowerCase().trim() === sheetName.toLowerCase().trim() 
    || t.name.toLowerCase().trim().includes(sheetName.toLowerCase().trim()));
  
  if (!found) {
    throw new Error(`Không tìm thấy tab nào có tên "${sheetName}" trong Google Sheets.`);
  }
  
  return fetchSheetCsv({ gid: found.gid });
}

