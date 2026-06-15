/**
 * ============================================================
 * Channel Dashboard Service — chuyển CSV grid 4 kênh thành KPI/JSON
 * ============================================================
 * Mỗi kênh có schema Sheet khác nhau → mỗi kênh 1 parser riêng.
 * Hiện đã làm: WEB. Shopee/TikTok/Facebook sẽ thêm sau khi Sếp duyệt design Web.
 * ============================================================
 */
import { listChannelTabs, fetchChannelTabRows, SheetTab } from '../lib/channelSheetsClient'; // eslint-disable-line @typescript-eslint/no-unused-vars
import { parseVndNumber } from '../lib/sheetClient';
import { getLatestInventorySnapshot } from './storageService';
import { logger } from '../lib/logger';

export interface WebDailyPoint {
  day:        number;            // 1..31
  date:       string;            // "DD/M/YYYY"
  targetRev:  number;            // target doanh thu/ngày
  actualRev:  number;            // doanh thu thực ngày
  pctDay:     number;            // % đạt trong ngày
  traffic:    number;            // lượt truy cập target
  crPct:      number;            // tỉ lệ chuyển đổi
  adsCost:    number;            // chi phí ads/ngày (target)
}

export interface WebMonthSummary {
  month:        number;          // 2..12 hoặc 1 (T1/2027)
  monthLabel:   string;          // "T6-2026"
  gid:          string;
  targetRev:    number;          // tổng target tháng (lấy từ sheet con)
  actualRev:    number;          // tổng đã đạt (cumulative)
  pctTarget:    number;          // %
  status:       'exceed' | 'met' | 'miss';  // Vượt / Đạt / Không đạt
  trafficAvg:   number;
  crPctAvg:     number;
  daily:        WebDailyPoint[];
}

export interface WebDashboard {
  channel:        'web';
  generatedAt:    string;
  currentMonth:   WebMonthSummary | null;
  allMonths:      WebMonthSummary[];      // overview tất cả tháng đã có
  yearlyTarget:   { year: number; total: number; fromMucTieuSheet: number };
  warnings:       string[];      // những mismatch / cảnh báo
}

// ─── Helpers ───────────────────────────────────────────────

function classifyStatus(pct: number): 'exceed' | 'met' | 'miss' {
  if (pct >= 100) return 'exceed';
  if (pct >= 90)  return 'met';
  return 'miss';
}

/** Tìm số tháng + năm trong tên tab. "DOANH THU THÁNG 6" → 6, "DOANH THU THÁNG 1/2027" → 1. */
function extractMonthFromTabName(name: string): number | null {
  const m = name.match(/THÁNG\s*(\d{1,2})/i);
  if (m) return parseInt(m[1], 10);
  return null;
}

// ─── Parser 1: Sheet MỤC TIÊU — tổng target tháng & năm ───

interface MonthlyTargetMap { [monthNum: number]: number }

function parseMucTieuSheet(rows: string[][]): { monthly: MonthlyTargetMap; yearTotal: number } {
  const monthly: MonthlyTargetMap = {};
  let yearTotal = 0;
  // Cột 8 = số tháng, cột 9 = target tháng (đọc từ inspection trước)
  for (const r of rows) {
    const m = parseInt((r[8] || '').trim(), 10);
    if (m >= 1 && m <= 12) {
      const target = parseVndNumber(r[9]);
      if (target > 0) monthly[m] = target;
    }
    // Hàng "2026" ở cột 0 → cột 1 = tổng năm
    if ((r[0] || '').trim() === '2026') yearTotal = parseVndNumber(r[1]);
    // Hàng "TỔNG" ở cột 7 → cột 9 = tổng tháng
    if ((r[7] || '').trim().toUpperCase() === 'TỔNG' && yearTotal === 0) {
      yearTotal = parseVndNumber(r[9]);
    }
  }
  return { monthly, yearTotal };
}

// ─── Parser 2: Sheet DOANH THU THÁNG X — daily + KPI ──────

function parseWebMonthSheet(rows: string[][], monthNum: number, tabName: string, gid: string): WebMonthSummary {
  // Header R1 col2 = target tháng. R2/R4 có thể là formula cross-sheet không đáng tin → bỏ.
  const targetFromSheet = parseVndNumber(rows[1]?.[2] || '');

  // Daily rows: bắt đầu từ row 8, dừng khi gặp row không phải ngày DD/M/YYYY.
  const daily: WebDailyPoint[] = [];
  for (let i = 8; i < rows.length; i++) {
    const dateStr = (rows[i]?.[0] || '').trim();
    if (!dateStr) break;
    const dayPart = parseInt(dateStr.split('/')[0], 10);
    if (!(dayPart >= 1 && dayPart <= 31)) break;
    daily.push({
      day:       dayPart,
      date:      dateStr,
      targetRev: parseVndNumber(rows[i][1] || ''),
      adsCost:   parseVndNumber(rows[i][2] || ''),
      traffic:   parseVndNumber(rows[i][3] || ''),
      crPct:     parseVndNumber(rows[i][5] || ''),
      actualRev: parseVndNumber(rows[i][6] || ''),
      pctDay:    parseVndNumber(rows[i][8] || ''),
    });
  }

  // Tin daily array (canonical). Row 2 ở header có thể là formula cross-sheet bị lỗi.
  const actualRev  = daily.reduce((s, d) => s + d.actualRev, 0);
  const pctTarget  = targetFromSheet > 0 ? Math.round((actualRev / targetFromSheet) * 1000) / 10 : 0;
  const daysWith   = daily.filter((d) => d.actualRev > 0 || d.traffic > 0).length;
  const safeDiv    = daysWith || 1;
  const trafficSum = daily.reduce((s, d) => s + d.traffic, 0);
  const crSum      = daily.reduce((s, d) => s + d.crPct, 0);

  return {
    month:       monthNum,
    monthLabel:  `T${monthNum}-2026`,
    gid,
    targetRev:   targetFromSheet,
    actualRev,
    pctTarget,
    status:      classifyStatus(pctTarget),
    trafficAvg:  Math.round(trafficSum / safeDiv),
    crPctAvg:    Math.round((crSum / safeDiv) * 100) / 100,
    daily,
  };
}

// ─── Main service: build dashboard cho kênh WEB ───────────

export async function buildWebDashboard(): Promise<WebDashboard> {
  const tabs = await listChannelTabs('web');
  const mucTieuTab = tabs.find((t) => t.name.toUpperCase().includes('MỤC TIÊU'));
  const monthTabs  = tabs.filter((t) => /DOANH THU THÁNG/i.test(t.name));

  // Đọc song song MỤC TIÊU + 12 tab tháng
  const [mucTieuRows, ...monthRowsList] = await Promise.all([
    mucTieuTab ? fetchChannelTabRows('web', mucTieuTab.gid) : Promise.resolve([] as string[][]),
    ...monthTabs.map((t) => fetchChannelTabRows('web', t.gid).catch(() => [] as string[][])),
  ]);

  const { monthly: monthlyTargets, yearTotal } = parseMucTieuSheet(mucTieuRows);

  const allMonths: WebMonthSummary[] = [];
  const warnings: string[] = [];
  for (let i = 0; i < monthTabs.length; i++) {
    const tab = monthTabs[i];
    const rows = monthRowsList[i] || [];
    if (rows.length === 0) continue;
    const mNum = extractMonthFromTabName(tab.name);
    if (mNum == null) continue;

    const summary = parseWebMonthSheet(rows, mNum, tab.name, tab.gid);
    // Override target từ MỤC TIÊU nếu có (source of truth)
    const targetFromMucTieu = monthlyTargets[mNum];
    if (targetFromMucTieu && targetFromMucTieu !== summary.targetRev) {
      warnings.push(
        `Tháng ${mNum}: Sheet "DOANH THU THÁNG ${mNum}" ghi target ${summary.targetRev.toLocaleString('vi-VN')}đ, ` +
        `nhưng sheet MỤC TIÊU là ${targetFromMucTieu.toLocaleString('vi-VN')}đ — nên thống nhất.`,
      );
      summary.targetRev = targetFromMucTieu;
      summary.pctTarget = targetFromMucTieu > 0
        ? Math.round((summary.actualRev / targetFromMucTieu) * 1000) / 10
        : 0;
      summary.status    = classifyStatus(summary.pctTarget);
    }
    allMonths.push(summary);
  }

  allMonths.sort((a, b) => a.month - b.month);

  // Tháng hiện tại (VN)
  const vnMonth = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
  const currentMonth = allMonths.find((m) => m.month === vnMonth) || allMonths[allMonths.length - 1] || null;

  // Tổng target năm tổng hợp từ 12 tháng (sanity check)
  const sumMonthlyTargets = Object.values(monthlyTargets).reduce((s, v) => s + v, 0);

  return {
    channel:      'web',
    generatedAt:  new Date().toISOString(),
    currentMonth,
    allMonths,
    yearlyTarget: { year: 2026, total: sumMonthlyTargets, fromMucTieuSheet: yearTotal },
    warnings,
  };
}

// ════════════════════════════════════════════════════════
// SHOPEE — Sheet THÁNG X: 15 cột/ngày (Target · GMV · NMV · Đơn · AOV · CR · Traffic · CTR · ADS GMV)
// ════════════════════════════════════════════════════════

export interface ShopeeDailyPoint {
  day:       number;
  date:      string;
  targetGMV: number;
  actualGMV: number;
  nmv:       number;
  orders:    number;
  aov:       number;
  crPct:     number;
  traffic:   number;
  ctrPct:    number;
  adsGMV:    number;
  pctDay:    number;
}

export interface ShopeeMonthSummary {
  tabName:    string;
  gid:        string;
  monthLabel: string;
  targetGMV:  number;
  actualGMV:  number;
  pctTarget:  number;
  status:     'exceed' | 'met' | 'miss';
  totalOrders: number;
  totalAdsGMV: number;
  avgAOV:     number;
  avgCRPct:   number;
  avgCTRPct:  number;
  avgTraffic: number;
  daysWithData: number;
  daily:      ShopeeDailyPoint[];
}

export interface ShopeeDashboard {
  channel:     'shopee';
  generatedAt: string;
  current:     ShopeeMonthSummary | null;
  allMonths:   ShopeeMonthSummary[];
  warnings:    string[];
}

function parseShopeeMonthSheet(rows: string[][], tabName: string, gid: string): ShopeeMonthSummary {
  const daily: ShopeeDailyPoint[] = [];
  // Daily rows: cột 2 = date DD/M/YYYY. Bắt đầu từ r2 (r0-r1 là header gộp).
  for (let i = 2; i < rows.length; i++) {
    const r = rows[i] || [];
    const dateStr = (r[2] || '').trim();
    const dayPart = parseInt((dateStr.split('/')[0] || '').trim(), 10);
    if (!(dayPart >= 1 && dayPart <= 31)) continue;
    // T5 lệch 1 cột so T3/T4/T6 → nhận diện qua col13: nếu có '%' thì layout chuẩn, không thì shifted.
    const isPct  = (s: string) => (s || '').includes('%');
    const shifted = !isPct(r[13] || '');
    const ctrPct = parseVndNumber(shifted ? (r[14] || '') : (r[13] || ''));
    const pctDay = parseVndNumber(shifted ? (r[15] || '') : (r[14] || ''));
    const adsGMV = parseVndNumber(shifted ? (r[16] || '') : (r[15] || ''));
    daily.push({
      day:       dayPart,
      date:      dateStr,
      targetGMV: parseVndNumber(r[1] || ''),
      actualGMV: parseVndNumber(r[4] || ''),
      nmv:       parseVndNumber(r[5] || ''),
      orders:    parseVndNumber(r[12] || ''),
      aov:       parseVndNumber(r[8] || ''),
      crPct:     parseVndNumber(r[9] || ''),
      traffic:   parseVndNumber(r[10] || ''),
      ctrPct, adsGMV, pctDay,
    });
  }

  const targetGMV   = daily.reduce((s, d) => s + d.targetGMV, 0);
  const actualGMV   = daily.reduce((s, d) => s + d.actualGMV, 0);
  const pctTarget   = targetGMV > 0 ? Math.round((actualGMV / targetGMV) * 1000) / 10 : 0;
  const totalOrders = daily.reduce((s, d) => s + d.orders, 0);
  const totalAdsGMV = daily.reduce((s, d) => s + d.adsGMV, 0);
  const totalTraffic = daily.reduce((s, d) => s + d.traffic, 0);
  const daysWithData = daily.filter((d) => d.actualGMV > 0 || d.orders > 0).length;
  const safeDiv     = daysWithData || 1;

  return {
    tabName, gid,
    monthLabel: tabName.replace(/\s+/g, ' ').trim(),
    targetGMV, actualGMV, pctTarget,
    status:      classifyStatus(pctTarget),
    totalOrders, totalAdsGMV,
    avgAOV:      totalOrders > 0 ? Math.round(actualGMV / totalOrders) : 0,
    avgCRPct:    Math.round((daily.reduce((s, d) => s + d.crPct, 0) / safeDiv) * 100) / 100,
    avgCTRPct:   Math.round((daily.reduce((s, d) => s + d.ctrPct, 0) / safeDiv) * 100) / 100,
    avgTraffic:  Math.round(totalTraffic / safeDiv),
    daysWithData,
    daily,
  };
}

export async function buildShopeeDashboard(): Promise<ShopeeDashboard> {
  const tabs = await listChannelTabs('shopee');
  const monthTabs = tabs.filter((t) => /THÁNG/i.test(t.name));

  const sheets = await Promise.all(
    monthTabs.map((t) => fetchChannelTabRows('shopee', t.gid).catch(() => [] as string[][])),
  );

  const allMonths: ShopeeMonthSummary[] = [];
  for (let i = 0; i < monthTabs.length; i++) {
    const tab  = monthTabs[i];
    const rows = sheets[i] || [];
    if (rows.length === 0) continue;
    const summary = parseShopeeMonthSheet(rows, tab.name, tab.gid);
    if (summary.daily.length === 0) continue;
    // Filter tab hỏng (template sai layout): CR > 100% hoặc AOV quá thấp
    if (summary.avgCRPct > 100 || (summary.avgAOV > 0 && summary.avgAOV < 1000)) continue;
    allMonths.push(summary);
  }

  // Sort: chọn tab có data mới nhất (nhiều daysWithData hoặc actualGMV > 0)
  // Hiển thị theo thứ tự tabs (T3, T4, T5, T6/2026, T6)
  const current = allMonths
    .slice()
    .sort((a, b) => (b.daysWithData - a.daysWithData) || (b.actualGMV - a.actualGMV))[0]
    || allMonths[allMonths.length - 1] || null;

  return {
    channel:     'shopee',
    generatedAt: new Date().toISOString(),
    current,
    allMonths,
    warnings:    [],
  };
}

// ════════════════════════════════════════════════════════
// TIKTOK — 2 format: PIVOT (rows=metric × cols=ngày) cho ACTUAL · TRACKING (rows=ngày × cols=4 nguồn) cho TARGET
// ════════════════════════════════════════════════════════

export interface TikTokTargetDaily {
  day: number; date: string;
  affiliate: number; vsa: number; ttms: number; livestream: number; total: number;
}
export interface TikTokActualDaily {
  day: number; date: string;
  gmv: number; nmv: number; refund: number; cogs: number; profit: number;
}
export interface TikTokMonthSummary {
  month: number; monthLabel: string;
  trackingTab?: { name: string; gid: string };
  pivotTab?:    { name: string; gid: string };
  // Target (nếu có)
  targetTotal?:     number;
  targetByChannel?: { affiliate: number; vsa: number; ttms: number; livestream: number };
  targetDaily?:     TikTokTargetDaily[];
  // Actual (nếu có)
  actualGMV?:       number;
  actualNMV?:       number;
  actualRefund?:    number;
  actualCOGS?:      number;
  profit?:          number;
  actualDaily?:     TikTokActualDaily[];
  daysWithActual:   number;
  pctTarget?:       number;
  status?:          'exceed' | 'met' | 'miss';
}
export interface TikTokDashboard {
  channel: 'tiktok'; generatedAt: string;
  current: TikTokMonthSummary | null;
  allMonths: TikTokMonthSummary[];
}

/** Parse tab tracking: row 0 header, row 1+ daily breakdown 4 nguồn target. */
function parseTikTokTracking(rows: string[][]): TikTokTargetDaily[] {
  const daily: TikTokTargetDaily[] = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] || [];
    const dateStr = (r[0] || '').trim();
    const dayPart = parseInt((dateStr.split('/')[0] || '').trim(), 10);
    if (!(dayPart >= 1 && dayPart <= 31)) continue;
    const total = parseVndNumber(r[5] || '');
    if (total === 0) continue;
    daily.push({
      day: dayPart, date: dateStr,
      affiliate:  parseVndNumber(r[1] || ''),
      vsa:        parseVndNumber(r[2] || ''),
      ttms:       parseVndNumber(r[3] || ''),
      livestream: parseVndNumber(r[4] || ''),
      total,
    });
  }
  return daily;
}

/** Parse tab pivot: row 1 = header dates, các row sau = metric (GMV/NMV/refund/COGS...) */
function parseTikTokPivot(rows: string[][]): TikTokActualDaily[] {
  if (rows.length < 3) return [];
  // Tìm row chứa "Ngày" ở col 0 → header dates
  let headerRow = -1;
  for (let r = 0; r < Math.min(rows.length, 5); r++) {
    if ((rows[r]?.[0] || '').trim().toLowerCase().includes('ngày')) { headerRow = r; break; }
  }
  if (headerRow < 0) return [];

  // Tìm các row metric chính theo nhãn
  const findRow = (keyword: string): number =>
    rows.findIndex((r) => (r[0] || '').toLowerCase().includes(keyword.toLowerCase()));
  const rowGMV    = findRow('Doanh thu GMV');
  const rowNMV    = findRow('Doanh thu NMV');
  const rowRefund = findRow('Số tiền hoàn hủy');
  const rowCOGS   = findRow('Tổng giá vốn');
  if (rowGMV < 0 || rowNMV < 0) return [];

  const header = rows[headerRow];
  const daily: TikTokActualDaily[] = [];
  for (let c = 1; c < header.length; c++) {
    const dateStr = (header[c] || '').trim();
    // Format có thể "1-3", "01/05/2026", "01-04-2026" — tách số đầu
    const dayPart = parseInt((dateStr.match(/^\d{1,2}/) || [''])[0], 10);
    if (!(dayPart >= 1 && dayPart <= 31)) continue;
    const gmv    = parseVndNumber(rows[rowGMV]?.[c]    || '');
    const nmv    = parseVndNumber(rows[rowNMV]?.[c]    || '');
    const refund = rowRefund > 0 ? parseVndNumber(rows[rowRefund]?.[c] || '') : 0;
    const cogs   = rowCOGS   > 0 ? parseVndNumber(rows[rowCOGS]?.[c]   || '') : 0;
    if (gmv === 0 && nmv === 0) continue;
    daily.push({ day: dayPart, date: dateStr, gmv, nmv, refund, cogs, profit: nmv - cogs });
  }
  return daily;
}

/** Nhận diện số tháng từ tên tab: "Tháng 3" → 3, "Dashboard tháng 5" → 5, "TRACKING THÁNG 6" → 6. */
function extractTikTokMonth(name: string): number | null {
  const m = name.match(/Th[áa]ng\s*(\d{1,2})/i);
  return m ? parseInt(m[1], 10) : null;
}

export async function buildTikTokDashboard(): Promise<TikTokDashboard> {
  const tabs = await listChannelTabs('tiktok');
  // Group tabs theo tháng + loại (tracking / pivot)
  const trackingTabs: SheetTab[] = tabs.filter((t) => /tracking/i.test(t.name) && !/khung giờ|chi phí/i.test(t.name));
  const pivotTabs:    SheetTab[] = tabs.filter((t) => /^Tháng\s*\d/i.test(t.name) || /Dashboard tháng/i.test(t.name));

  const allTabs = [...trackingTabs, ...pivotTabs];
  const allRows = await Promise.all(allTabs.map((t) => fetchChannelTabRows('tiktok', t.gid).catch(() => [] as string[][])));

  const monthMap = new Map<number, TikTokMonthSummary>();
  const getOrInit = (m: number): TikTokMonthSummary => {
    if (!monthMap.has(m)) monthMap.set(m, { month: m, monthLabel: `T${m}-2026`, daysWithActual: 0 });
    return monthMap.get(m)!;
  };

  // Tracking → target
  for (let i = 0; i < trackingTabs.length; i++) {
    const tab = trackingTabs[i];
    const m   = extractTikTokMonth(tab.name);
    if (m == null) continue;
    const daily = parseTikTokTracking(allRows[i] || []);
    if (daily.length === 0) continue;
    const s = getOrInit(m);
    s.trackingTab    = { name: tab.name, gid: tab.gid };
    s.targetDaily    = daily;
    s.targetTotal    = daily.reduce((a, d) => a + d.total, 0);
    s.targetByChannel = {
      affiliate:  daily.reduce((a, d) => a + d.affiliate, 0),
      vsa:        daily.reduce((a, d) => a + d.vsa, 0),
      ttms:       daily.reduce((a, d) => a + d.ttms, 0),
      livestream: daily.reduce((a, d) => a + d.livestream, 0),
    };
  }

  // Pivot → actual
  for (let i = 0; i < pivotTabs.length; i++) {
    const tab = pivotTabs[i];
    const m   = extractTikTokMonth(tab.name);
    if (m == null) continue;
    const daily = parseTikTokPivot(allRows[trackingTabs.length + i] || []);
    if (daily.length === 0) continue;
    const s = getOrInit(m);
    s.pivotTab       = { name: tab.name, gid: tab.gid };
    s.actualDaily    = daily;
    s.actualGMV      = daily.reduce((a, d) => a + d.gmv, 0);
    s.actualNMV      = daily.reduce((a, d) => a + d.nmv, 0);
    s.actualRefund   = daily.reduce((a, d) => a + d.refund, 0);
    s.actualCOGS     = daily.reduce((a, d) => a + d.cogs, 0);
    s.profit         = s.actualNMV - s.actualCOGS;
    s.daysWithActual = daily.length;
  }

  // Tính % đạt
  for (const m of monthMap.values()) {
    if (m.targetTotal && m.actualNMV !== undefined) {
      m.pctTarget = Math.round((m.actualNMV / m.targetTotal) * 1000) / 10;
      m.status    = classifyStatus(m.pctTarget);
    }
  }

  const allMonths = Array.from(monthMap.values()).sort((a, b) => a.month - b.month);
  const vnMonth = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
  const current = allMonths.find((m) => m.month === vnMonth) || allMonths[allMonths.length - 1] || null;

  return { channel: 'tiktok', generatedAt: new Date().toISOString(), current, allMonths };
}

// ════════════════════════════════════════════════════════
// FACEBOOK — Sheet DATA DOANH THU: 2 vùng song song
//   Vùng phải (col 6-7): Ngày | Doanh thu/ngày aggregated
//   Vùng trái (col 0-4): Đơn chi tiết (Ngày, Mã SP, Tên SP, SL, COD)
// ════════════════════════════════════════════════════════

export interface FacebookDailyPoint {
  day: number; date: string; revenue: number;
}
export interface FacebookProduct {
  sku: string; name: string; qty: number; revenue: number;
  // Ghép tồn kho Q-ERP — gộp biến thể theo mã gốc (FB "428" → Q-ERP "428-*")
  stockAvailable?: number;   // tổng tồn khả dụng các biến thể
  variantCount?:   number;   // số biến thể Q-ERP khớp tiền tố
  dailySales?:     number;   // tốc độ bán/ngày (Q-ERP, mọi kênh)
  daysLeft?:       number;   // số ngày còn bán (tồn / tốc độ); 999 = không bán
  stockTag?:       'low' | 'ok' | 'none';  // none = không khớp mã Q-ERP nào
}
export interface FacebookMonthSummary {
  month: number; monthLabel: string;
  totalRevenue: number;
  daysWithData: number;
  avgPerDay: number;
  daily: FacebookDailyPoint[];
  topProducts: FacebookProduct[];
}
export interface FacebookDashboard {
  channel: 'facebook'; generatedAt: string;
  current: FacebookMonthSummary | null;
  allMonths: FacebookMonthSummary[];
}

/** Parse ngày dạng "DD/MM/YYYY" → {day, month, year}; null nếu sai format */
function parseDateDMY(s: string): { day: number; month: number; year: number } | null {
  const m = (s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const day   = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const year  = parseInt(m[3], 10);
  if (!(day >= 1 && day <= 31) || !(month >= 1 && month <= 12)) return null;
  return { day, month, year };
}

export async function buildFacebookDashboard(): Promise<FacebookDashboard> {
  const tabs    = await listChannelTabs('facebook');
  const dataTab = tabs.find((t) => /DATA DOANH THU(?! MÀU)/i.test(t.name));
  if (!dataTab) return { channel: 'facebook', generatedAt: new Date().toISOString(), current: null, allMonths: [] };

  const rows = await fetchChannelTabRows('facebook', dataTab.gid);

  // Vùng phải col 6-7: tổng doanh thu/ngày
  const dailyByMonth = new Map<number, Map<number, { date: string; revenue: number }>>();
  for (const r of rows) {
    const d = parseDateDMY(r[6] || '');
    const rev = parseVndNumber(r[7] || '');
    if (!d || rev <= 0) continue;
    if (!dailyByMonth.has(d.month)) dailyByMonth.set(d.month, new Map());
    dailyByMonth.get(d.month)!.set(d.day, { date: r[6].trim(), revenue: rev });
  }

  // Vùng trái col 0-4: SP chi tiết → group theo tháng + SP để tính top
  const productsByMonth = new Map<number, Map<string, FacebookProduct>>();
  for (const r of rows) {
    const d = parseDateDMY(r[0] || '');
    if (!d) continue;
    const sku  = (r[1] || '').trim();
    const name = (r[2] || '').trim();
    const qty  = parseVndNumber(r[3] || '');
    const rev  = parseVndNumber(r[4] || '');
    if (!sku || rev <= 0) continue;
    const key = `${sku}__${name}`;
    if (!productsByMonth.has(d.month)) productsByMonth.set(d.month, new Map());
    const map = productsByMonth.get(d.month)!;
    const prev = map.get(key);
    if (prev) { prev.qty += qty; prev.revenue += rev; }
    else      { map.set(key, { sku, name, qty, revenue: rev }); }
  }

  const allMonths: FacebookMonthSummary[] = [];
  for (const [month, dayMap] of dailyByMonth.entries()) {
    const daily: FacebookDailyPoint[] = Array.from(dayMap.entries())
      .map(([day, v]) => ({ day, date: v.date, revenue: v.revenue }))
      .sort((a, b) => a.day - b.day);
    const totalRevenue = daily.reduce((s, d) => s + d.revenue, 0);
    const daysWithData = daily.length;
    const topProducts  = Array.from((productsByMonth.get(month) || new Map<string, FacebookProduct>()).values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);
    allMonths.push({
      month, monthLabel: `T${month}-2026`,
      totalRevenue,
      daysWithData,
      avgPerDay: daysWithData > 0 ? Math.round(totalRevenue / daysWithData) : 0,
      daily,
      topProducts,
    });
  }
  allMonths.sort((a, b) => a.month - b.month);

  // ── Ghép tồn kho Q-ERP vào top sản phẩm (gộp biến thể theo mã gốc) ──
  // FB ghi mã gốc (vd "428"); Q-ERP ghi mã biến thể ("428-19", "428-74"...).
  try {
    const snap     = await getLatestInventorySnapshot();
    const invItems = snap?.inventory?.items ?? [];
    if (invItems.length) {
      const stockOf = (skuRaw: string) => {
        const base = (skuRaw || '').trim();
        if (!base) return null;
        const variants      = invItems.filter((it) => it.productCode === base || it.productCode.startsWith(base + '-'));
        const stockAvailable = variants.reduce((s, it) => s + (it.availableQty ?? 0), 0);
        const dailySales     = variants.reduce((s, it) => s + (it.avgDailySales ?? 0), 0);
        const variantCount   = variants.length;
        const daysLeft       = dailySales > 0 ? Math.round(stockAvailable / dailySales) : (stockAvailable > 0 ? 999 : 0);
        const stockTag: 'low' | 'ok' | 'none' = variantCount === 0 ? 'none' : (daysLeft <= 20 ? 'low' : 'ok');
        return { stockAvailable, dailySales: Math.round(dailySales * 10) / 10, variantCount, daysLeft, stockTag };
      };
      for (const m of allMonths) {
        m.topProducts = m.topProducts.map((p) => {
          const st = stockOf(p.sku);
          return st ? { ...p, ...st } : p;
        });
      }
    }
  } catch (e) {
    logger.warn(`[Facebook] Ghép tồn kho lỗi: ${(e as Error).message}`);
  }

  const vnMonth = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
  const current = allMonths.find((m) => m.month === vnMonth) || allMonths[allMonths.length - 1] || null;

  return { channel: 'facebook', generatedAt: new Date().toISOString(), current, allMonths };
}
