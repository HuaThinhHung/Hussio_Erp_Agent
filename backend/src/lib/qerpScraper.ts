/**
 * ============================================================
 * Q-ERP Scraper — Tồn kho (Playwright, không cần API trả phí)
 * ============================================================
 * Cơ chế: mở trang tồn kho QianYi bằng phiên đã đăng nhập (storageState),
 * để TRANG tự gọi API nội bộ (/biz/inventory/warehouse/sku/summary + /query)
 * — Playwright "nghe" response JSON (đúng payload/token vì trang tự gửi).
 *
 * Quy trình:
 *   1) Chạy 1 lần:  npm run qerp:login   (đăng nhập → lưu data/qerp-auth.json)
 *   2) Quét:        npm run qerp:scrape  | nút "Quét ngay" | cron hằng ngày
 *
 * Lần chạy đầu lưu raw JSON (data/qerp-raw.json) để chuẩn hoá tên field.
 * ============================================================
 */
import { chromium, BrowserContext } from 'playwright';
import * as path from 'path';
import * as fs from 'fs/promises';
import { logger } from './logger';
import { InventoryData, InventoryItem } from '../services/storageService';

// Profile Chrome riêng — lưu ĐẦY ĐỦ phiên (cookie + localStorage + sessionStorage)
export const QERP_PROFILE_DIR = path.resolve(__dirname, '../../data/qerp-profile');
const RAW_FILE       = path.resolve(__dirname, '../../data/qerp-raw.json');
const INVENTORY_URL  = process.env.QERP_INVENTORY_URL || 'https://asia.qianyierp.com/views/inventory/querynew';
const WAREHOUSE      = process.env.QERP_WAREHOUSE || 'HUSSIO_01';

export async function hasQerpAuth(): Promise<boolean> {
  try { const items = await fs.readdir(QERP_PROFILE_DIR); return items.length > 0; } catch { return false; }
}

/**
 * Mở Chrome THẬT với profile lưu sẵn (giữ nguyên phiên đăng nhập đầy đủ).
 * Dùng persistent context → khác storageState (vốn thiếu sessionStorage → mất phiên).
 * Ưu tiên channel 'chrome'; máy không có Chrome → fallback Chromium.
 */
export async function launchQerpContext(headless: boolean): Promise<BrowserContext> {
  const opts = {
    headless,
    viewport: headless ? { width: 1366, height: 768 } : null,
    args: headless 
      ? ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-setuid-sandbox'] 
      : ['--disable-blink-features=AutomationControlled', '--start-maximized'],
  };
  try {
    return await chromium.launchPersistentContext(QERP_PROFILE_DIR, { ...opts, channel: 'chrome' });
  } catch {
    return await chromium.launchPersistentContext(QERP_PROFILE_DIR, opts);
  }
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

/**
 * Chuẩn hoá 1 SKU từ payload Q-ERP (/biz/inventory/warehouse/sku/query → .result[]).
 * Tên field thật (xác nhận từ qerp-raw.json):
 *   sku · title · color · size · available · total · allocated · shippingQuantity
 *   purchaseCost (VND) · price · avgThirtySales · thirtySales · saleDays
 *   firstInventoryAge · skuInventoryPerformanceResultDOList[].performanceType
 */
function mapItem(raw: unknown): InventoryItem {
  const it = raw as Record<string, unknown>;
  const availableQty  = num(it.available);
  const costPrice     = num(it.purchaseCost);                       // giá vốn 1 cái (VND)
  const avgDailySales = num(it.avgThirtySales ?? it.avgFifteenSales ?? it.avgSevenSales);
  const sold30        = num(it.thirtySales);
  const saleDays      = num(it.saleDays);                           // số ngày còn bán (999 ≈ không bán)
  const ageDays       = num(it.firstInventoryAge);
  const perfList      = it.skuInventoryPerformanceResultDOList as Array<Record<string, unknown>> | undefined;
  const performance   = String(perfList?.[0]?.performanceType ?? '') || undefined;
  return {
    productCode:   String(it.sku ?? it.barcode ?? ''),
    productName:   String(it.title ?? ''),
    color:         it.color ? String(it.color) : undefined,
    size:          it.size ? String(it.size) : undefined,
    warehouseCode: String(it.warehouseName ?? WAREHOUSE),
    totalQty:      num(it.total),
    availableQty,
    onwayQty:      num(it.shippingQuantity),
    frozenQty:     num(it.allocated),
    avgDailySales,
    sold30,
    daysLeft:      saleDays,
    ageDays,
    costPrice,
    sellPrice:     num(it.price) || undefined,
    stockValue:    Math.round(availableQty * costPrice),            // vốn đọng (VND)
    performance,
  };
}

function parseInventory(summary: unknown, rawItems: unknown[]): InventoryData {
  const s = ((summary as Record<string, unknown>)?.result
         ?? (summary as Record<string, unknown>)?.props
         ?? summary ?? {}) as Record<string, unknown>;

  const totalQty       = num(s.total);
  const totalAvailable = num(s.totalAvailable);
  const totalOnway     = num(s.totalShippingQuantity);

  const items = rawItems.slice(0, 8000).map(mapItem).filter((i) => i.productCode);
  classifyItems(items);

  const totalStockValue = items.reduce((sum, i) => sum + (i.stockValue ?? 0), 0);
  const lowStockCount   = items.filter((i) => i.tag === 'low').length;
  const hotCount        = items.filter((i) => i.tag === 'hot').length;
  const newCount        = items.filter((i) => i.tag === 'new').length;
  const slowCount       = items.filter((i) => i.tag === 'slow').length;
  const deadStockValue  = items.filter((i) => i.tag === 'slow').reduce((sum, i) => sum + (i.stockValue ?? 0), 0);

  return {
    warehouseCode:  WAREHOUSE,
    totalSkus:      items.length,
    totalQty:       totalQty || items.reduce((a, i) => a + i.totalQty, 0),
    totalAvailable: totalAvailable || items.reduce((a, i) => a + i.availableQty, 0),
    totalOnway,
    totalStockValue,
    lowStockCount,
    hotCount,
    newCount,
    slowCount,
    deadStockValue,
    items,
    source:         'qerp_scrape',
  };
}

/**
 * Gán nhãn phân loại mỗi SKU — ưu tiên nhãn gốc Q-ERP (performanceType) rồi heuristic.
 *  - low : có nhu cầu bán nhưng sắp hết (hết hàng / còn ≤ 10 ngày bán) → cần nhập gấp
 *  - hot : bán chạy (Q-ERP gắn HOT, hoặc top ~20% tốc độ bán)
 *  - new : hàng mới (Q-ERP gắn NEW, hoặc mới nhập ≤ 21 ngày)
 *  - slow: bán chậm / ế (Q-ERP gắn SLOW, hoặc còn tồn mà ~không bán / >120 ngày mới hết) → vốn đọng
 *  - normal: còn lại
 */
function classifyItems(items: InventoryItem[]): void {
  const sales = items.map((i) => i.avgDailySales ?? 0).filter((v) => v > 0).sort((a, b) => b - a);
  const hotThreshold = sales.length > 0 ? (sales[Math.floor(sales.length * 0.2)] ?? 0) : 0; // top ~20%

  for (const it of items) {
    const avail = it.availableQty;
    const dleft = it.daysLeft ?? 0;
    const vel   = it.avgDailySales ?? 0;
    const age   = it.ageDays ?? 0;
    const perf  = (it.performance ?? '').toUpperCase();

    if (vel > 0 && (avail <= 0 || (dleft > 0 && dleft <= 10)))              it.tag = 'low';
    else if (perf.includes('HOT'))                                          it.tag = 'hot';
    else if (vel > 0 && hotThreshold > 0 && vel >= hotThreshold)            it.tag = 'hot';
    else if (perf.includes('NEW') || (age > 0 && age <= 21))                it.tag = 'new';
    else if (perf.includes('SLOW') || perf.includes('UNSAL') || perf.includes('DEAD')) it.tag = 'slow';
    else if (avail > 0 && (vel === 0 || dleft > 120))                       it.tag = 'slow';
    else                                                                    it.tag = 'normal';
  }
}

interface CapturedReq { url: string; method: string; headers: Record<string, string>; postData: string | null; }

/** Header an toàn để replay (bỏ các header sẽ tự tính lại / gây lỗi). */
function replayHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    const lk = k.toLowerCase();
    if (lk === 'content-length' || lk === 'host' || lk === 'accept-encoding' || lk.startsWith(':')) continue;
    out[k] = v;
  }
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'content-type')) out['Content-Type'] = 'application/json';
  return out;
}

/**
 * Lấy TOÀN BỘ SKU bằng cách phát lại request /query (dùng cookie + token của phiên hiện tại),
 * tăng pageSize & lặp trang tới khi hết. Trả mảng item gộp.
 */
async function fetchAllItems(ctx: BrowserContext, req: CapturedReq): Promise<unknown[]> {
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(req.postData || '{}'); } catch { /* postData không phải JSON */ }

  // Q-ERP dùng phân trang offset/limit: {"offset":0,"limit":50,...}
  const limitKey  = ['limit', 'pageSize', 'size', 'rows', 'pageCount'].find((k) => k in body);
  const offsetKey = ['offset', 'start', 'skip', 'from'].find((k) => k in body);
  const pageKey   = ['pageNo', 'pageNum', 'page', 'current', 'pageIndex'].find((k) => k in body);
  const REQ_LIMIT = 500;
  if (limitKey) body[limitKey] = REQ_LIMIT;               // xin trang lớn (server có thể giới hạn)
  const headers = replayHeaders(req.headers);

  const all: unknown[] = [];
  let effSize = 0;
  for (let p = 1; p <= 120; p++) {
    if (offsetKey) body[offsetKey] = all.length;          // bỏ qua số đã lấy
    else if (pageKey) body[pageKey] = p;
    const resp = await ctx.request.fetch(req.url, { method: req.method, headers, data: JSON.stringify(body) });
    if (!resp.ok()) break;
    const json = await resp.json().catch(() => null) as Record<string, unknown> | null;
    const arr  = Array.isArray(json?.result) ? (json!.result as unknown[]) : [];
    if (arr.length === 0) break;
    all.push(...arr);
    if (p === 1) effSize = arr.length;                    // cỡ trang thực tế (server có thể giới hạn < REQ_LIMIT)
    if (arr.length < effSize) break;                      // trang cuối
    if (!offsetKey && !pageKey) break;                    // không có khoá phân trang → 1 lần là hết
  }
  return all;
}

/** Quét tồn kho từ portal QianYi (cần đã đăng nhập 1 lần) */
export async function scrapeInventory(): Promise<InventoryData> {
  if (!(await hasQerpAuth())) {
    throw new Error('Chưa có phiên đăng nhập Q-ERP. Chạy 1 lần:  npm run qerp:login');
  }

  // Cho phép chạy headless qua cấu hình QERP_HEADLESS
  const headless = process.env.QERP_HEADLESS === 'true';
  const ctx = await launchQerpContext(headless);
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();

    let summary: unknown = null;
    let firstQuery: Record<string, unknown> | null = null;
    let queryReq: CapturedReq | null = null;

    page.on('request', (req) => {
      const u = req.url();
      if (u.includes('/biz/inventory/warehouse/sku/query') && req.method() === 'POST' && !queryReq) {
        queryReq = { url: u, method: req.method(), headers: req.headers(), postData: req.postData() };
      }
    });
    page.on('response', async (res) => {
      const u = res.url();
      try {
        if (u.includes('/biz/inventory/warehouse/sku/summary')) summary = await res.json();
        else if (u.includes('/biz/inventory/warehouse/sku/query') && !firstQuery) firstQuery = await res.json();
      } catch { /* response không phải JSON */ }
    });

    await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    // Thoát NGAY khi đã bắt đủ tồn kho (tối đa ~30s) thay vì chờ cứng
    for (let i = 0; i < 60; i++) {
      if (summary && firstQuery) break;
      await page.waitForTimeout(500);
    }

    if (!summary && !firstQuery) {
      const dbgUrl = page.url();
      await page.screenshot({ path: path.resolve(__dirname, '../../data/qerp-debug.png') }).catch(() => {});
      throw new Error(`Không bắt được dữ liệu tồn kho. Trang đang ở: ${dbgUrl} (ảnh: data/qerp-debug.png). Thử đăng nhập lại: npm run qerp:login`);
    }

    // Lấy đủ SKU: phát lại request /query (phân trang). Lỗi → dùng trang đầu đã bắt được.
    const firstResult = (firstQuery as { result?: unknown } | null)?.result;
    let items: unknown[] = Array.isArray(firstResult) ? firstResult : [];
    if (queryReq) {
      try {
        const all = await fetchAllItems(ctx, queryReq);
        if (all.length > items.length) items = all;
      } catch (e) {
        logger.warn(`[Scraper] Phân trang thất bại, dùng trang đầu: ${(e as Error).message}`);
      }
    }

    // Lưu raw (gọn) để tham chiếu field
    await fs.writeFile(RAW_FILE, JSON.stringify({
      summary,
      totalItems: items.length,
      sample: items.slice(0, 2),
      queryRequest: queryReq ? { url: (queryReq as CapturedReq).url, postData: (queryReq as CapturedReq).postData } : null,
    }, null, 2)).catch(() => {});

    const data = parseInventory(summary, items);

    // Quét được 0 SKU = phiên Q-ERP hết hạn / trang chưa tải đúng → KHÔNG để ghi đè dữ liệu tốt
    if (data.totalSkus === 0) {
      await page.screenshot({ path: path.resolve(__dirname, '../../data/qerp-debug.png') }).catch(() => {});
      throw new Error('Quét được 0 SKU — phiên Q-ERP có thể đã hết hạn. Bấm "Đăng nhập Q-ERP" để đăng nhập lại rồi quét.');
    }

    logger.info(`[Scraper] Tồn kho: ${data.totalSkus} SKU · ${data.totalAvailable} khả dụng · hot ${data.hotCount} · mới ${data.newCount} · chậm ${data.slowCount} · sắp hết ${data.lowStockCount}`);
    return data;
  } finally {
    await ctx.close();
  }
}

/**
 * Kiểm tra xem session cookie trong qerp-profile còn hạn hay đã hết hạn.
 * Thực hiện bằng cách chạy trình duyệt ẩn danh (headless), truy cập trang tồn kho.
 * Nếu bị redirect sang trang login/register thì coi như phiên đã chết.
 */
export async function validateCookieHealth(): Promise<{ valid: boolean; error?: string }> {
  if (!(await hasQerpAuth())) {
    return { valid: false, error: 'Chưa từng đăng nhập (thư mục profile trống).' };
  }
  const ctx = await launchQerpContext(true); // Luôn chạy ẩn danh khi kiểm tra sức khoẻ cookie
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const url = page.url();
    if (/\/login/.test(url) || /\/register/.test(url) || url.includes('qianyierp.com/login')) {
      return { valid: false, error: 'Phiên đăng nhập đã hết hạn (bị chuyển hướng về trang login).' };
    }
    return { valid: true };
  } catch (e) {
    return { valid: false, error: `Lỗi kết nối hoặc timeout: ${(e as Error).message}` };
  } finally {
    await ctx.close();
  }
}

