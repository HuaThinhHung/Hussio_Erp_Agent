/**
 * ============================================================
 * Q-ERP Scraper — Tồn kho (Playwright, không cần API trả phí)
 * ============================================================
 * Cơ chế:
 *   1) Auto-login: đọc QERP_USERNAME/PASSWORD từ .env, tự điền form đăng nhập.
 *      Phiên được lưu vào persistent Chrome profile (data/qerp-profile).
 *   2) Mở trang tồn kho → để trang tự gọi API nội bộ Q-ERP.
 *   3) Phân trang toàn bộ SKU bằng Vue $http (chạy từ bên trong trang)
 *      → không cần replay request bên ngoài → không bị "illegal.request".
 *   4) Lấy thêm: danh mục SP (/biz/sku_category/get_all).
 *
 * Lần chạy đầu lưu raw JSON (data/qerp-raw.json) để tham chiếu field.
 * ============================================================
 */
import { chromium, BrowserContext, Page } from 'playwright';
import * as path from 'path';
import * as fs from 'fs/promises';
import { logger } from './logger';
import { withQerpLock } from './qerpLock';
import { InventoryData, InventoryItem } from '../services/storageService';

// ─── Cấu hình ─────────────────────────────────────────────────────────────
export const QERP_PROFILE_DIR = path.resolve(__dirname, '../../data/qerp-profile');
const RAW_FILE      = path.resolve(__dirname, '../../data/qerp-raw.json');
const BASE_URL      = (process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com').replace(/\/$/, '');
const INVENTORY_URL = process.env.QERP_INVENTORY_URL || `${BASE_URL}/views/inventory/querynew`;
const LOGIN_URL     = `${BASE_URL}/views/login`;
const WAREHOUSE     = process.env.QERP_WAREHOUSE || 'HUSSIO_01';
// Số lần retry khi scrape lỗi
const MAX_RETRIES = 3;

// ─── Helpers ──────────────────────────────────────────────────────────────

export async function hasQerpAuth(): Promise<boolean> {
  try { const items = await fs.readdir(QERP_PROFILE_DIR); return items.length > 0; } catch { return false; }
}

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

/**
 * Mở Chrome với persistent profile (giữ nguyên phiên đăng nhập).
 * Ưu tiên Chrome thật; fallback về Chromium nếu không có.
 */
export async function launchQerpContext(headless = false): Promise<BrowserContext> {
  const opts = {
    headless,
    viewport: headless ? { width: 1366, height: 768 } : null as null,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      ...(headless ? [] : ['--start-maximized']),
    ],
  };
  try {
    return await chromium.launchPersistentContext(QERP_PROFILE_DIR, { ...opts, channel: 'chrome' });
  } catch {
    return await chromium.launchPersistentContext(QERP_PROFILE_DIR, opts);
  }
}

// ─── Auto-Login ───────────────────────────────────────────────────────────

/**
 * Kiểm tra trang hiện tại có ở màn hình đăng nhập không.
 */
async function isOnLoginPage(page: Page): Promise<boolean> {
  const url = page.url();
  return /\/(login|register|forget|su)/.test(url) || url === BASE_URL + '/';
}

/**
 * Tự động đăng nhập bằng credentials trong .env.
 * Trả về true nếu thành công, false/throw nếu thất bại.
 */
export async function autoLoginWithCredentials(ctx: BrowserContext): Promise<boolean> {
  const username = process.env.QERP_USERNAME;
  const password = process.env.QERP_PASSWORD;
  if (!username || !password) {
    logger.warn('[Scraper] Thiếu QERP_USERNAME / QERP_PASSWORD trong .env — không thể auto-login.');
    return false;
  }

  const page = ctx.pages()[0] ?? await ctx.newPage();
  logger.info('[Scraper] Đang auto-login Q-ERP...');

  await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.waitForTimeout(1500);

  // Điền username — thử nhiều selector phổ biến của QianYi
  const userSelectors = [
    'input[name="account"]',
    'input[placeholder*="账号"]',
    'input[placeholder*="账户"]',
    'input[placeholder*="account" i]',
    'input[placeholder*="username" i]',
    'input[type="text"]:not([type="password"])',
  ];
  let filled = false;
  for (const sel of userSelectors) {
    try {
      await page.fill(sel, username, { timeout: 2000 });
      filled = true;
      break;
    } catch { /* thử tiếp */ }
  }
  if (!filled) throw new Error('Không tìm thấy ô nhập tên đăng nhập trên trang login Q-ERP.');

  await page.waitForTimeout(500);

  // Điền password
  await page.fill('input[type="password"]', password);
  await page.waitForTimeout(500);

  // Bấm đăng nhập
  const submitSelectors = ['button[type="submit"]', '.login-btn', '.submit-btn', 'button:has-text("登录")', 'button:has-text("Login")'];
  for (const sel of submitSelectors) {
    try { await page.click(sel, { timeout: 2000 }); break; } catch { /* thử tiếp */ }
  }

  // Chờ chuyển sang trang chính (tối đa 30s)
  try {
    await page.waitForFunction(() => {
      const url = window.location.href;
      return !url.includes('/login') && !url.includes('/register') && url.includes('/views/');
    }, { timeout: 30_000 });
    logger.info('[Scraper] ✅ Auto-login Q-ERP thành công!');
    await page.waitForTimeout(2000); // Để profile lưu session
    return true;
  } catch {
    await page.screenshot({ path: path.resolve(__dirname, '../../data/qerp-login-fail.png') }).catch(() => {});
    throw new Error('Auto-login thất bại — kiểm tra lại QERP_USERNAME / QERP_PASSWORD (ảnh: data/qerp-login-fail.png)');
  }
}

// ─── Phân trang qua Vue $http (CHÍNH) ─────────────────────────────────────

/**
 * Lấy toàn bộ SKU bằng cách gọi API từ bên trong trang.
 * Thử theo thứ tự:
 *   1. Vue $http (globalProperties — thêm nhiều selector)
 *   2. fetch() + window.getUmxToken() làm Authorization header
 *   3. XMLHttpRequest (một số app chặn fetch nhưng cho XHR)
 */
async function fetchAllViaPageEval(page: Page): Promise<{ items: unknown[]; method: string }> {
  logger.info('[Scraper] Thử phân trang qua page.evaluate()...');

  const result = await page.evaluate(async (): Promise<{ items: unknown[]; method: string; error?: string }> => {
    const LIMIT = 200;
    const BASE_BODY = { originCurrency: false, limit: LIMIT, enable: 1, queryType: 'FULL_BLUR' };

    // ── Helper: paginate với bất kỳ hàm gọi API nào ──────────────
    async function paginate(
      caller: (offset: number) => Promise<unknown[]>
    ): Promise<unknown[]> {
      const all: unknown[] = [];
      for (let p = 0; p < 60; p++) {
        const items = await caller(all.length);
        all.push(...items);
        if (items.length < LIMIT) break;
      }
      return all;
    }

    // ── 1. Vue $http (thử nhiều selector) ────────────────────────
    try {
      const roots = [
        document.querySelector('#app'),
        document.querySelector('[data-v-app]'),
        document.querySelector('.app-wrapper'),
        document.documentElement,
      ];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let $http: any = null;
      for (const root of roots) {
        if (!root) continue;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = root as any;
        $http = r.__vue_app__?.config?.globalProperties?.$http
              || r.__vue_app__?.config?.globalProperties?.$axios
              || r.__vue__?.$http
              || r.__vue__?.$axios;
        if ($http) break;
      }
      if ($http) {
        const items = await paginate(async (offset) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const resp: any = await $http.post('/biz/inventory/warehouse/sku/query', { ...BASE_BODY, offset });
          const data = resp?.data ?? resp;
          return Array.isArray(data?.result) ? data.result : [];
        });
        if (items.length > 0) return { items, method: 'vue_http' };
      }
    } catch (_e) { /* thử tiếp */ }

    // ── 2. fetch() + umxToken header ────────────────────────────
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const token = (window as any).getUmxToken?.() || '';
      const makeHeaders = (extra: Record<string, string> = {}) => ({
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { 'Authorization': token, 'X-Token': token, 'umxToken': token } : {}),
        ...extra,
      });

      const items = await paginate(async (offset) => {
        const r = await fetch('/biz/inventory/warehouse/sku/query', {
          method: 'POST',
          headers: makeHeaders(),
          body: JSON.stringify({ ...BASE_BODY, offset }),
          credentials: 'include',
        });
        const json = await r.json() as { result?: unknown[]; success?: boolean };
        if (!json?.success && json?.result === undefined) return [];
        return Array.isArray(json?.result) ? json.result : [];
      });
      if (items.length > 0) return { items, method: 'fetch_token' };
    } catch (_e) { /* thử tiếp */ }

    // ── 3. XMLHttpRequest ────────────────────────────────────────
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const token = (window as any).getUmxToken?.() || '';
      const xhrPost = (offset: number): Promise<unknown[]> =>
        new Promise((resolve) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', '/biz/inventory/warehouse/sku/query', true);
          xhr.setRequestHeader('Content-Type', 'application/json');
          xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');
          if (token) { xhr.setRequestHeader('Authorization', token); xhr.setRequestHeader('X-Token', token); }
          xhr.withCredentials = true;
          xhr.onreadystatechange = () => {
            if (xhr.readyState !== 4) return;
            try {
              const j = JSON.parse(xhr.responseText) as { result?: unknown[] };
              resolve(Array.isArray(j?.result) ? j.result : []);
            } catch { resolve([]); }
          };
          xhr.onerror = () => resolve([]);
          xhr.send(JSON.stringify({ ...BASE_BODY, offset }));
        });

      const items = await paginate(xhrPost);
      if (items.length > 0) return { items, method: 'xhr_token' };
    } catch (_e) { /* thử tiếp */ }

    return { items: [], method: 'none', error: 'Tất cả phương thức đều thất bại' };
  });

  if (result.items.length === 0) {
    throw new Error(result.error ?? 'page.evaluate trả về 0 SKU');
  }
  logger.info(`[Scraper] page.evaluate (${result.method}): ${result.items.length} SKU`);
  return { items: result.items, method: result.method };
}

// ─── Phân trang qua UI Navigation (FALLBACK) ──────────────────────────────

/**
 * Fallback: click qua từng trang trong UI Q-ERP, bắt response.
 * Dùng khi Vue $http không khả dụng.
 */
async function fetchAllByUINavigation(page: Page): Promise<{ items: unknown[]; method: string }> {
  logger.info('[Scraper] Dùng UI navigation (fallback)...');
  const allItems: unknown[] = [];
  const seenOffsets = new Set<number>();

  // Bắt TẤT CẢ response từ /biz/inventory/warehouse/sku/query
  const handler = async (res: import('playwright').Response) => {
    if (!res.url().includes('/biz/inventory/warehouse/sku/query')) return;
    try {
      const json = (await res.json()) as { result?: unknown[] };
      if (Array.isArray(json?.result) && json.result.length > 0) {
        allItems.push(...json.result);
        seenOffsets.add(allItems.length);
      }
    } catch { /* bỏ qua */ }
  };
  page.on('response', handler);

  // Reload trang để bắt response trang đầu (listener đã sẵn sàng trước reload)
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000); // Chờ data load

  // Đọc tổng số SKU và số trang từ DOM
  const pagination = await page.evaluate(() => {
    // Tìm text "Tổng số X" hoặc số trang cuối
    const totalEl = document.querySelector('.el-pagination__total, [class*="total"]');
    const totalText = totalEl?.textContent || '';
    const total = parseInt(totalText.replace(/[^\d]/g, '') || '0');
    return { total };
  });

  const ITEMS_PER_PAGE = 200;
  const totalPages = Math.max(1, Math.ceil(pagination.total / ITEMS_PER_PAGE));
  logger.info(`[Scraper] UI nav: tổng ${pagination.total} SKU, ${totalPages} trang`);

  // Click qua từng trang 2, 3, ...
  for (let pg = 2; pg <= totalPages; pg++) {
    try {
      // Tìm nút trang số pg hoặc nút next
      const clicked = await page.evaluate((pageNum: number) => {
        // Tìm pagination button theo số trang
        const buttons = Array.from(document.querySelectorAll('.el-pager li, .el-pager .number'));
        const target = buttons.find((b) => b.textContent?.trim() === String(pageNum));
        if (target) { (target as HTMLElement).click(); return true; }

        // Fallback: bấm nút next (>)
        const nextBtn = document.querySelector('.el-pagination .btn-next, button[aria-label*="next" i]') as HTMLElement;
        if (nextBtn && !nextBtn.hasAttribute('disabled')) { nextBtn.click(); return true; }

        return false;
      }, pg);

      if (!clicked) break;

      // Chờ response về
      await page.waitForResponse(
        (r) => r.url().includes('/biz/inventory/warehouse/sku/query'),
        { timeout: 15_000 }
      ).catch(() => {});
      await page.waitForTimeout(500);
    } catch (e) {
      logger.warn(`[Scraper] UI nav: lỗi trang ${pg}: ${(e as Error).message}`);
      break;
    }
  }

  page.off('response', handler);
  logger.info(`[Scraper] UI nav: tổng cộng ${allItems.length} SKU`);
  return { items: allItems, method: 'ui_navigation' };
}

// ─── Lấy danh mục sản phẩm ────────────────────────────────────────────────

/**
 * Lấy danh mục SP từ /biz/sku_category/get_all.
 * Trả về map: id → tên danh mục.
 */
async function scrapeCategories(page: Page): Promise<Record<string, string>> {
  try {
    const cats = await page.evaluate(async (): Promise<Array<{ id: unknown; name?: string; categoryName?: string }>> => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const $http = (document.querySelector('#app') as any)?.__vue_app__?.config?.globalProperties?.$http;
      if ($http) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r: any = await $http.get('/biz/sku_category/get_all');
        const data = r?.data ?? r;
        return Array.isArray(data?.result) ? data.result : Array.isArray(data) ? data : [];
      }
      // Fallback: raw fetch
      const r = await fetch('/biz/sku_category/get_all', { credentials: 'include' });
      const json = await r.json() as { result?: unknown[] };
      return Array.isArray(json?.result) ? json.result as Array<{ id: unknown; name?: string }> : [];
    });

    const map: Record<string, string> = {};
    for (const c of cats) {
      const id = String(c.id ?? '');
      const name = String(c.name ?? c.categoryName ?? '');
      if (id && name) map[id] = name;
    }
    logger.info(`[Scraper] Danh mục: ${Object.keys(map).length} nhóm`);
    return map;
  } catch (e) {
    logger.warn(`[Scraper] Không lấy được danh mục: ${(e as Error).message}`);
    return {};
  }
}

// ─── Map + Classify ───────────────────────────────────────────────────────

function mapItem(raw: unknown, categories: Record<string, string>): InventoryItem {
  const it = raw as Record<string, unknown>;
  const availableQty  = num(it.available);
  const costPrice     = num(it.purchaseCost);
  const avgDailySales = num(it.avgThirtySales ?? it.avgFifteenSales ?? it.avgSevenSales);
  const sold30        = num(it.thirtySales);
  const saleDays      = num(it.saleDays);
  const ageDays       = num(it.firstInventoryAge);
  const perfList      = it.skuInventoryPerformanceResultDOList as Array<Record<string, unknown>> | undefined;
  const performance   = String(perfList?.[0]?.performanceType ?? '') || undefined;
  const categoryId    = String(it.categoryId ?? it.skuCategoryId ?? '');
  const category      = categories[categoryId] || undefined;

  return {
    productCode:   String(it.sku ?? it.barcode ?? ''),
    productName:   String(it.title ?? ''),
    color:         it.color  ? String(it.color)  : undefined,
    size:          it.size   ? String(it.size)   : undefined,
    category,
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
    stockValue:    Math.round(availableQty * costPrice),
    performance,
  };
}

function classifyItems(items: InventoryItem[]): void {
  const sales = items.map((i) => i.avgDailySales ?? 0).filter((v) => v > 0).sort((a, b) => b - a);
  const hotThreshold = sales.length > 0 ? (sales[Math.floor(sales.length * 0.2)] ?? 0) : 0;

  for (const it of items) {
    const avail = it.availableQty;
    const dleft = it.daysLeft ?? 0;
    const vel   = it.avgDailySales ?? 0;
    const age   = it.ageDays ?? 0;
    const perf  = (it.performance ?? '').toUpperCase();

    if      (vel > 0 && (avail <= 0 || (dleft > 0 && dleft <= 10)))               it.tag = 'low';
    else if (perf.includes('HOT'))                                                 it.tag = 'hot';
    else if (vel > 0 && hotThreshold > 0 && vel >= hotThreshold)                  it.tag = 'hot';
    else if (perf.includes('NEW') || (age > 0 && age <= 21))                      it.tag = 'new';
    else if (perf.includes('SLOW') || perf.includes('UNSAL') || perf.includes('DEAD')) it.tag = 'slow';
    else if (avail > 0 && (vel === 0 || dleft > 120))                             it.tag = 'slow';
    else                                                                           it.tag = 'normal';
  }
}

function parseInventory(summary: unknown, rawItems: unknown[], categories: Record<string, string>): InventoryData {
  const s = ((summary as Record<string, unknown>)?.result
          ?? (summary as Record<string, unknown>)?.props
          ?? summary ?? {}) as Record<string, unknown>;

  const totalQty       = num(s.total);
  const totalAvailable = num(s.totalAvailable);
  const totalOnway     = num(s.totalShippingQuantity);

  const items = rawItems.slice(0, 10_000).map((r) => mapItem(r, categories)).filter((i) => i.productCode);
  classifyItems(items);

  const totalStockValue = items.reduce((sum, i) => sum + (i.stockValue ?? 0), 0);
  const lowStockCount   = items.filter((i) => i.tag === 'low').length;
  const hotCount        = items.filter((i) => i.tag === 'hot').length;
  const newCount        = items.filter((i) => i.tag === 'new').length;
  const slowCount       = items.filter((i) => i.tag === 'slow').length;
  const deadStockValue  = items.filter((i) => i.tag === 'slow').reduce((sum, i) => sum + (i.stockValue ?? 0), 0);

  return {
    warehouseCode:   WAREHOUSE,
    totalSkus:       items.length,
    totalQty:        totalQty  || items.reduce((a, i) => a + i.totalQty, 0),
    totalAvailable:  totalAvailable || items.reduce((a, i) => a + i.availableQty, 0),
    totalOnway,
    totalStockValue,
    lowStockCount,
    hotCount,
    newCount,
    slowCount,
    deadStockValue,
    categories,
    items,
    source: 'qerp_scrape',
  };
}

// ─── Cookie health check ──────────────────────────────────────────────────

export async function validateCookieHealth(): Promise<{ valid: boolean; error?: string }> {
  if (!(await hasQerpAuth())) {
    return { valid: false, error: 'Chưa từng đăng nhập (thư mục profile trống).' };
  }
  return withQerpLock('validate:cookie', async () => {
  const ctx = await launchQerpContext(true);
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    const url = page.url();
    if (/\/(login|register)/.test(url)) {
      return { valid: false, error: 'Phiên đăng nhập đã hết hạn (bị chuyển về trang login).' };
    }
    return { valid: true };
  } catch (e) {
    return { valid: false, error: `Lỗi kết nối: ${(e as Error).message}` };
  } finally {
    await ctx.close();
  }
  });
}

// ─── Replay-based pagination (dùng headers thật bắt từ trang) ────────────

interface CapturedReq { url: string; method: string; headers: Record<string, string>; body: string }

/** Bỏ các header gây lỗi khi replay */
function cleanHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(':') || lk === 'content-length' || lk === 'accept-encoding') continue;
    out[k] = v;
  }
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'content-type')) {
    out['Content-Type'] = 'application/json';
  }
  return out;
}

/**
 * Phân trang bằng cách replay request với headers THẬT bắt được từ trình duyệt.
 * Dùng ctx.request (chia sẻ cookie với browser context).
 */
async function fetchAllViaReplay(ctx: BrowserContext, req: CapturedReq, firstItems: unknown[]): Promise<{ items: unknown[]; method: string }> {
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(req.body); } catch { /* bỏ qua */ }

  const headers = cleanHeaders(req.headers);
  // Log headers để debug lần sau (bỏ giá trị nhạy cảm)
  logger.info(`[Scraper] Replay headers: ${Object.keys(headers).join(', ')}`);

  // Xác định key phân trang
  const limitKey  = ['limit', 'pageSize', 'size'].find((k) => k in body);
  const offsetKey = ['offset', 'start', 'from'].find((k) => k in body);
  const pageKey   = ['pageNo', 'pageNum', 'page', 'current'].find((k) => k in body);

  const PAGE_SIZE = limitKey ? Math.max(num(body[limitKey]), 200) : 200;
  if (limitKey) body[limitKey] = PAGE_SIZE;

  const all: unknown[] = [...firstItems];

  for (let p = 1; p <= 50; p++) {
    if (offsetKey) body[offsetKey] = all.length;
    else if (pageKey) body[pageKey] = p + 1;
    else break; // Không có key phân trang → chỉ 1 trang

    const resp = await ctx.request.fetch(req.url, {
      method: req.method,
      headers,
      data: JSON.stringify(body),
    }).catch(() => null);

    if (!resp || !resp.ok()) {
      const txt = resp ? await resp.text().catch(() => '') : 'no response';
      logger.warn(`[Scraper] Replay trang ${p + 1} thất bại: ${txt.substring(0, 100)}`);
      break;
    }

    const json = await resp.json().catch(() => null) as Record<string, unknown> | null;
    const items = Array.isArray(json?.result) ? (json!.result as unknown[]) : [];
    if (items.length === 0) break;
    all.push(...items);
    if (items.length < PAGE_SIZE) break;
  }

  logger.info(`[Scraper] Replay: ${all.length} SKU tổng (${firstItems.length} từ trang 1 + ${all.length - firstItems.length} từ phân trang)`);
  return { items: all, method: 'replay_real_headers' };
}

// ─── Main scrapeInventory ─────────────────────────────────────────────────

/**
 * Quét toàn bộ tồn kho từ Q-ERP portal.
 *  - Tự động đăng nhập lại nếu phiên hết hạn (cần QERP_USERNAME/PASSWORD trong .env).
 *  - Bắt request THẬT từ trình duyệt → replay với headers đúng để phân trang.
 *  - Lấy thêm danh mục sản phẩm.
 *  - Retry tối đa MAX_RETRIES lần.
 */
export async function scrapeInventory(): Promise<InventoryData> {
  return withQerpLock('scrape:inventory', async () => {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 1) {
      const delaySec = attempt * 60;
      logger.info(`[Scraper] Retry lần ${attempt}/${MAX_RETRIES}, chờ ${delaySec}s...`);
      await new Promise((r) => setTimeout(r, delaySec * 1000));
    }

    const headless = process.env.QERP_HEADLESS === 'true';
    const ctx = await launchQerpContext(headless);
    try {
      const page = ctx.pages()[0] ?? await ctx.newPage();

      // ── Bước 1: Gắn listeners TRƯỚC KHI navigate ──────────────
      let summary: unknown = null;
      let capturedReq: CapturedReq | null = null;
      const firstPageItems: unknown[] = [];

      page.on('request', (req) => {
        const u = req.url();
        if (u.includes('/biz/inventory/warehouse/sku/query') && req.method() === 'POST' && !capturedReq) {
          capturedReq = {
            url: u,
            method: req.method(),
            headers: req.headers(),
            body: req.postData() ?? '{}',
          };
          logger.info(`[Scraper] Bắt được request query (headers: ${Object.keys(capturedReq.headers).join(', ')})`);
        }
      });
      page.on('response', async (res) => {
        const u = res.url();
        try {
          if (u.includes('/biz/inventory/warehouse/sku/summary') && !summary) {
            summary = await res.json();
          }
          if (u.includes('/biz/inventory/warehouse/sku/query') && firstPageItems.length === 0) {
            const json = (await res.json()) as { result?: unknown[] };
            if (Array.isArray(json?.result)) firstPageItems.push(...json.result);
            logger.info(`[Scraper] Trang đầu: ${firstPageItems.length} SKU`);
          }
        } catch { /* bỏ qua */ }
      });

      // ── Bước 2: Navigate → auto-login nếu cần ─────────────────
      await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForTimeout(2000);

      if (await isOnLoginPage(page)) {
        logger.info('[Scraper] Phiên hết hạn — thử auto-login...');
        await autoLoginWithCredentials(ctx);
        await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
        await page.waitForTimeout(3000);
      }

      if (await isOnLoginPage(page)) {
        throw new Error('Vẫn ở trang login sau auto-login — kiểm tra QERP_USERNAME/PASSWORD.');
      }

      // Chờ trang đầu load đầy đủ (summary + query)
      for (let i = 0; i < 30; i++) {
        if (summary && firstPageItems.length > 0 && capturedReq) break;
        await page.waitForTimeout(500);
      }
      logger.info(`[Scraper] Sau trang đầu: summary=${!!summary}, items=${firstPageItems.length}, req=${!!capturedReq}`);

      // ── Bước 3: Lấy danh mục (chạy song song, không chặn) ─────
      const categories = await scrapeCategories(page);

      // ── Bước 4: Phân trang ──────────────────────────────────────
      // Ưu tiên: replay headers thật → Vue $http → UI nav
      let allItems: unknown[] = [];
      let method = 'unknown';

      if (capturedReq && firstPageItems.length > 0) {
        try {
          const r = await fetchAllViaReplay(ctx, capturedReq, firstPageItems);
          allItems = r.items;
          method   = r.method;
        } catch (e) {
          logger.warn(`[Scraper] Replay thất bại: ${(e as Error).message}`);
        }
      }

      // Fallback 1: page.evaluate (Vue $http / fetch / XHR)
      if (allItems.length < 100) {
        try {
          const r = await fetchAllViaPageEval(page);
          allItems = r.items;
          method   = r.method;
        } catch (e) {
          logger.warn(`[Scraper] page.evaluate thất bại: ${(e as Error).message}`);
        }
      }

      // Fallback 2: UI navigation
      if (allItems.length < 100) {
        try {
          const r = await fetchAllByUINavigation(page);
          allItems = r.items;
          method   = r.method;
        } catch (e) {
          logger.warn(`[Scraper] UI nav thất bại: ${(e as Error).message}`);
          // Cuối cùng: dùng trang đầu nếu có
          if (firstPageItems.length > 0) {
            allItems = firstPageItems;
            method   = 'first_page_only';
          }
        }
      }

      // ── Bước 5: Lưu raw JSON để debug ─────────────────────────
      await fs.writeFile(RAW_FILE, JSON.stringify({
        capturedAt: new Date().toISOString(),
        method,
        totalItems: allItems.length,
        categoryCount: Object.keys(categories).length,
        capturedHeaders: capturedReq ? Object.keys((capturedReq as CapturedReq).headers) : [],
        summary,
        sample: allItems.slice(0, 2),
      }, null, 2)).catch(() => {});

      const data = parseInventory(summary, allItems, categories);

      if (data.totalSkus === 0) {
        await page.screenshot({ path: path.resolve(__dirname, '../../data/qerp-debug.png') }).catch(() => {});
        throw new Error('Quét được 0 SKU. Kiểm tra phiên đăng nhập (ảnh: data/qerp-debug.png).');
      }

      logger.info(
        `[Scraper] ✅ Hoàn tất (${method}): ${data.totalSkus} SKU · ` +
        `${data.totalAvailable} khả dụng · hot ${data.hotCount} · mới ${data.newCount} · ` +
        `chậm ${data.slowCount} · sắp hết ${data.lowStockCount} · ${Object.keys(categories).length} danh mục`
      );
      return data;

    } catch (e) {
      lastError = e as Error;
      logger.error(`[Scraper] Lần ${attempt} thất bại: ${lastError.message}`);
      try {
        const pg = ctx.pages()[0];
        if (pg) await pg.screenshot({ path: path.resolve(__dirname, `../../data/qerp-debug-attempt${attempt}.png`) });
      } catch { /* bỏ qua */ }
    } finally {
      await ctx.close().catch(() => {});
    }
  }

  throw lastError ?? new Error('Scrape thất bại sau tất cả lần retry.');
  });
}
