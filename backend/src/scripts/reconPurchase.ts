/**
 * reconPurchase.ts — RECON module MUA HÀNG (Purchase) của Q-ERP.
 * Đăng nhập (creds .env) → mở/định hướng tới trang Mua hàng → BẮT mọi API nội bộ
 * /biz/ liên quan purchase/order + lưu raw (endpoint, số field, mẫu 2 bản ghi)
 * ra data/qerp-purchase-recon.json để dựng scraper Phase 3.
 *
 * Chạy:  cd backend && npm run qerp:recon-purchase
 * (Cần đã đăng nhập Q-ERP 1 lần — hoặc creds trong .env để auto-login.)
 * KHÔNG ghi gì lên Q-ERP — chỉ đọc & lưu file recon cục bộ.
 */
import '../loadEnv';
import { chromium, BrowserContext, Page } from 'playwright';
import * as fs from 'fs/promises';
import * as path from 'path';
import { autoLoginWithCredentials, QERP_PROFILE_DIR } from '../lib/qerpScraper';

const BASE_URL = (process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com').replace(/\/$/, '');
const INVENTORY_URL = process.env.QERP_INVENTORY_URL || `${BASE_URL}/views/inventory/querynew`;

// URL trang Mua hàng ứng viên (QianYi hay đặt dưới /views/purchase/*)
const PURCHASE_URLS = [
  `${BASE_URL}/views/purchase/order`,
  `${BASE_URL}/views/purchase/purchaseorder`,
  `${BASE_URL}/views/purchase/order/query`,
  `${BASE_URL}/views/purchase`,
];
const isLogin = (u: string) => /\/(login|register|forget|su)\b/.test(u) || u === BASE_URL + '/';
const wanted = (p: string) => /\/biz\//.test(p) && /(purchase|order|supplier|vendor|asn|inbound|stockin)/i.test(p);

interface Ep { path: string; method: string; count: number | null; keys: string[]; sample: unknown }

(async () => {
  const opts = { headless: false, viewport: null as null, args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--start-maximized'] };
  let ctx: BrowserContext;
  try { ctx = await chromium.launchPersistentContext(QERP_PROFILE_DIR, { ...opts, channel: 'chrome' }); }
  catch { ctx = await chromium.launchPersistentContext(QERP_PROFILE_DIR, opts); }

  const eps = new Map<string, Ep>();
  const allBiz = new Set<string>();
  const attach = (page: Page) => {
    page.on('response', async (res) => {
      const u = res.url();
      if (!u.includes('/biz/')) return;
      const p = u.replace(BASE_URL, '').split('?')[0];
      allBiz.add(p);
      if (!wanted(p) || eps.has(p)) return;
      if (!(res.headers()['content-type'] || '').includes('json')) return;
      try {
        const j = await res.json() as Record<string, unknown>;
        const arr = Array.isArray(j?.result) ? j.result : (Array.isArray(j?.data) ? j.data : null);
        eps.set(p, {
          path: p, method: res.request().method(),
          count: arr ? arr.length : null,
          keys: arr ? Object.keys((arr[0] as object) || {}).slice(0, 30) : Object.keys((j.result ?? j) as object).slice(0, 30),
          sample: arr ? arr.slice(0, 2) : j,
        });
      } catch { /* bỏ qua */ }
    });
  };

  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    attach(page);

    await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);
    if (isLogin(page.url())) { await autoLoginWithCredentials(ctx); await page.waitForTimeout(2000); }

    // 1) Thử trực tiếp các URL trang Mua hàng
    for (const url of PURCHASE_URLS) {
      try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }); await page.waitForTimeout(4000); } catch { /* thử URL khác */ }
    }

    // 2) Thử click menu "Purchase"/"采购"/"Mua hàng" + submenu đầu
    try {
      await page.goto(`${BASE_URL}/views/`, { waitUntil: 'domcontentloaded', timeout: 30_000 }); await page.waitForTimeout(3000);
      for (const label of ['Purchase', '采购', 'Mua hàng', 'Mua']) {
        const loc = page.locator(`text="${label}"`).first();
        if (await loc.count() > 0) {
          await loc.click({ timeout: 3000 }).catch(() => {});
          await page.waitForTimeout(2500);
          const sub = page.locator('.el-menu-item:visible, .el-menu--inline .el-menu-item').first();
          if (await sub.count() > 0) { await sub.click({ timeout: 2500 }).catch(() => {}); await page.waitForTimeout(3500); }
          break;
        }
      }
    } catch { /* */ }

    const list = Array.from(eps.values()).sort((a, b) => a.path.localeCompare(b.path));
    const out = {
      capturedAt: new Date().toISOString(),
      loggedIn: !isLogin(page.url()),
      purchaseEndpoints: list,
      allBizEndpointsSeen: Array.from(allBiz).sort(),
    };
    const file = path.resolve(__dirname, '../../data/qerp-purchase-recon.json');
    await fs.writeFile(file, JSON.stringify(out, null, 2), 'utf8');
    console.log(`\n✅ RECON XONG. Bắt được ${list.length} endpoint Mua hàng (trong ${allBiz.size} /biz/ tổng).`);
    console.log(`   Đã lưu: ${file}`);
    console.log(`   -> Gửi file này cho Claude để dựng scraper Phase 3.`);
    if (!list.length) console.log('   (Chưa bắt được endpoint purchase — có thể tài khoản chưa có quyền hoặc menu khác tên. Cứ gửi file, có allBizEndpointsSeen để dò.)');
  } catch (e) {
    console.error('Recon lỗi:', (e as Error).message);
  } finally {
    await ctx.close().catch(() => {});
    process.exit(0);
  }
})();
