/**
 * ============================================================
 * qerpModuleScraper.ts — KHUNG QUÉT ĐA-MODULE Q-ERP (Phase 1)
 * ============================================================
 * "Máy đúc" tái sử dụng cho mọi module Q-ERP, dựa trên cơ chế đã
 * chứng minh ở qerpScraper.ts (login Chrome bền + bắt API thật).
 *
 * Cung cấp 2 kiểu quét:
 *   1) interceptEndpoints() — BẮT RESPONSE khi mở trang (cho endpoint
 *      TỔNG HỢP như console/*: 1 response/endpoint, KHÔNG phân trang).
 *   2) scrapePaginated()    — REPLAY request thật để phân trang toàn bộ
 *      (cho endpoint DANH SÁCH như Purchase/Finance — Phase 3+).
 *
 * Tái dùng launchQerpContext + autoLoginWithCredentials từ qerpScraper.ts
 * → KHÔNG đụng tới scraper tồn kho đang chạy ổn.
 * ============================================================
 */
import { BrowserContext, Page, Response as PWResponse } from 'playwright';
import * as path from 'path';
import * as fs from 'fs/promises';
import { launchQerpContext, autoLoginWithCredentials } from './qerpScraper';
import { withQerpLock } from './qerpLock';
import { logger } from './logger';

const BASE_URL = (process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com').replace(/\/$/, '');

/** Trang hiện tại có đang ở màn hình đăng nhập không */
function isLoginUrl(url: string): boolean {
  return /\/(login|register|forget|su)\b/.test(url) || url === BASE_URL + '/';
}

/** Đảm bảo đã đăng nhập (auto-login bằng .env nếu phiên hết hạn) */
async function ensureLoggedIn(ctx: BrowserContext, page: Page): Promise<boolean> {
  if (!isLoginUrl(page.url())) return true;
  logger.info('[ModuleScraper] Phiên hết hạn — thử auto-login...');
  try {
    await autoLoginWithCredentials(ctx);
  } catch (e) {
    logger.warn(`[ModuleScraper] Auto-login lỗi: ${(e as Error).message}`);
    return false;
  }
  return !isLoginUrl(page.url());
}

/** Rút gọn URL → path không query (vd /biz/console/get/profit/data) */
function pathOf(url: string): string {
  return url.replace(BASE_URL, '').split('?')[0];
}

// ════════════════════════════════════════════════════════
// 1) INTERCEPT — bắt response các endpoint tổng hợp
// ════════════════════════════════════════════════════════

export interface InterceptOptions {
  /** Các URL trang sẽ ghé lần lượt để kích hoạt API (gom dồn response). */
  pageUrls: string[];
  /** Lọc: path /biz/ nào cần giữ (vd p => p.includes('/biz/console/')). */
  match: (path: string) => boolean;
  /** Chờ mỗi trang để widget gọi API xong (ms, mặc định 4500). */
  settleMs?: number;
  headless?: boolean;
}

export interface InterceptOutput {
  loggedIn: boolean;
  /** path (không query) → JSON response đã parse. */
  responses: Record<string, unknown>;
}

/**
 * Mở các trang Q-ERP, để trang tự gọi API nội bộ, BẮT response JSON khớp `match`.
 * Dùng cho endpoint tổng hợp (console/*) — không cần biết request body.
 */
export async function interceptEndpoints(opts: InterceptOptions): Promise<InterceptOutput> {
  return withQerpLock('intercept-endpoints', async () => {
  const headless = opts.headless ?? (process.env.QERP_HEADLESS === 'true');
  const ctx = await launchQerpContext(headless);
  const responses: Record<string, unknown> = {};

  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();

    const onResp = async (res: PWResponse): Promise<void> => {
      const u = res.url();
      if (!u.includes('/biz/')) return;
      const p = pathOf(u);
      if (p in responses || !opts.match(p)) return;
      const ct = res.headers()['content-type'] || '';
      if (!ct.includes('json')) return;
      try { responses[p] = await res.json(); } catch { /* bỏ qua */ }
    };
    page.on('response', onResp);

    // Ghé trang đầu + đăng nhập nếu cần
    const first = opts.pageUrls[0] ?? `${BASE_URL}/views/`;
    await page.goto(first, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);
    if (isLoginUrl(page.url())) {
      const ok = await ensureLoggedIn(ctx, page);
      if (!ok) { page.off('response', onResp); return { loggedIn: false, responses }; }
    }

    // Ghé lần lượt từng trang ứng viên — gom dồn response (trang lỗi thì bỏ qua)
    for (const url of opts.pageUrls) {
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        await page.waitForTimeout(opts.settleMs ?? 4500);
      } catch { /* thử URL kế tiếp */ }
    }

    page.off('response', onResp);
    logger.info(`[ModuleScraper] interceptEndpoints: bắt được ${Object.keys(responses).length} endpoint.`);
    return { loggedIn: true, responses };
  } finally {
    await ctx.close().catch(() => {});
  }
  });
}

// ════════════════════════════════════════════════════════
// 2) PAGINATE — replay request thật để phân trang (Phase 3+)
// ════════════════════════════════════════════════════════

interface CapturedReq { url: string; method: string; headers: Record<string, string>; body: string }

function num(v: unknown): number {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/[^\d.-]/g, ''));
  return isNaN(n) ? 0 : n;
}

/** Bỏ header gây lỗi khi replay (giữ nguyên logic đã chứng minh ở qerpScraper) */
function cleanHeaders(h: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    const lk = k.toLowerCase();
    if (lk.startsWith(':') || lk === 'content-length' || lk === 'accept-encoding') continue;
    out[k] = v;
  }
  if (!Object.keys(out).some((k) => k.toLowerCase() === 'content-type')) out['Content-Type'] = 'application/json';
  return out;
}

export interface PaginateOptions {
  /** URL trang module (vd trang đơn mua hàng) — để trang tự gọi query đầu tiên. */
  pageUrl: string;
  /** Substring của endpoint query cần bắt & replay (vd '/biz/purchase/order/query'). */
  queryMatch: string;
  /** (tuỳ chọn) Substring endpoint summary để lấy số tổng. */
  summaryMatch?: string;
  maxPages?: number;
  settleMs?: number;
  headless?: boolean;
}

export interface PaginateOutput {
  loggedIn: boolean;
  items: unknown[];
  summary: unknown;
  method: string;
}

/**
 * Phân trang TOÀN BỘ một endpoint danh sách bằng cách bắt request thật
 * (headers + body) rồi replay qua ctx.request (chia sẻ cookie). Trả về
 * mảng item thô — caller tự map sang schema của mình.
 */
export async function scrapePaginated(opts: PaginateOptions): Promise<PaginateOutput> {
  return withQerpLock(`paginate:${opts.queryMatch}`, async () => {
  const headless = opts.headless ?? (process.env.QERP_HEADLESS === 'true');
  const ctx = await launchQerpContext(headless);
  const maxPages = opts.maxPages ?? 50;

  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();

    let summary: unknown = null;
    let capturedReq: CapturedReq | null = null;
    const firstItems: unknown[] = [];

    page.on('request', (req) => {
      const u = req.url();
      if (u.includes(opts.queryMatch) && req.method() === 'POST' && !capturedReq) {
        capturedReq = { url: u, method: req.method(), headers: req.headers(), body: req.postData() ?? '{}' };
      }
    });
    page.on('response', async (res) => {
      const u = res.url();
      try {
        if (opts.summaryMatch && u.includes(opts.summaryMatch) && !summary) summary = await res.json();
        if (u.includes(opts.queryMatch) && firstItems.length === 0) {
          const j = (await res.json()) as { result?: unknown[] };
          if (Array.isArray(j?.result)) firstItems.push(...j.result);
        }
      } catch { /* bỏ qua */ }
    });

    await page.goto(opts.pageUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);
    if (isLoginUrl(page.url())) {
      const ok = await ensureLoggedIn(ctx, page);
      if (!ok) return { loggedIn: false, items: [], summary: null, method: 'login_failed' };
      await page.goto(opts.pageUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    }

    // Chờ trang đầu gọi xong query (+ summary nếu có)
    for (let i = 0; i < 30; i++) {
      if (capturedReq && firstItems.length > 0) break;
      await page.waitForTimeout(500);
    }

    if (!capturedReq || firstItems.length === 0) {
      return { loggedIn: true, items: firstItems, summary, method: 'first_page_only' };
    }

    // Replay phân trang với headers THẬT
    const req = capturedReq as CapturedReq;
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(req.body); } catch { /* bỏ qua */ }
    const headers = cleanHeaders(req.headers);

    const limitKey  = ['limit', 'pageSize', 'size'].find((k) => k in body);
    const offsetKey = ['offset', 'start', 'from'].find((k) => k in body);
    const pageKey   = ['pageNo', 'pageNum', 'page', 'current'].find((k) => k in body);
    const PAGE_SIZE = limitKey ? Math.max(num(body[limitKey]), 200) : 200;
    if (limitKey) body[limitKey] = PAGE_SIZE;

    const all: unknown[] = [...firstItems];
    for (let p = 1; p <= maxPages; p++) {
      if (offsetKey) body[offsetKey] = all.length;
      else if (pageKey) body[pageKey] = p + 1;
      else break;

      const resp = await ctx.request.fetch(req.url, {
        method: req.method, headers, data: JSON.stringify(body),
      }).catch(() => null);
      if (!resp || !resp.ok()) break;

      const json = await resp.json().catch(() => null) as { result?: unknown[] } | null;
      const items = Array.isArray(json?.result) ? json!.result : [];
      if (items.length === 0) break;
      all.push(...items);
      if (items.length < PAGE_SIZE) break;
    }

    logger.info(`[ModuleScraper] scrapePaginated(${opts.queryMatch}): ${all.length} item.`);
    return { loggedIn: true, items: all, summary, method: 'replay_real_headers' };
  } finally {
    await ctx.close().catch(() => {});
  }
  });
}

// ════════════════════════════════════════════════════════
// Tiện ích lưu raw để tham chiếu field (giống qerp-raw.json)
// ════════════════════════════════════════════════════════

/** Ghi raw JSON ra data/<name>.json để soi field khi tinh chỉnh ánh xạ. */
export async function saveModuleRaw(name: string, payload: unknown): Promise<void> {
  const file = path.resolve(__dirname, `../../data/${name}.json`);
  await fs.writeFile(file, JSON.stringify(payload, null, 2), 'utf8').catch(() => {});
}
