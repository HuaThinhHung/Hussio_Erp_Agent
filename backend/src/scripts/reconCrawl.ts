/**
 * reconCrawl.ts — CRAWL các module Q-ERP bằng cách CLICK menu (Vue router) + sub-item,
 * cào SẠCH mọi API /biz/ của từng module + cấu trúc dữ liệu (count/keys/sample).
 * Mục tiêu: biết module nào CÓ dữ liệu thật để dựng scraper. Read-only.
 *
 * Chạy:  cd backend && npx ts-node --transpile-only src/scripts/reconCrawl.ts
 * Lưu: data/qerp-crawl-recon.json
 */
import '../loadEnv';
import { chromium, BrowserContext, Page } from 'playwright';
import * as fs from 'fs/promises';
import * as path from 'path';
import { autoLoginWithCredentials, QERP_PROFILE_DIR } from '../lib/qerpScraper';

const BASE_URL = (process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com').replace(/\/$/, '');
const INVENTORY_URL = process.env.QERP_INVENTORY_URL || `${BASE_URL}/views/inventory/querynew`;
const isLogin = (u: string) => /\/(login|register|forget|su)\b/.test(u) || u === BASE_URL + '/';

// Module ưu tiên cào (đủ dữ liệu cho AI COO)
const MODULES = ['Finance', 'Settlement', 'GWMS', 'Purchase', 'Order', 'Report'];

interface EpInfo { count: number | null; keys: string[]; sample: unknown }

(async () => {
  const opts = { headless: false, viewport: null as null, args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--start-maximized'] };
  let ctx: BrowserContext;
  try { ctx = await chromium.launchPersistentContext(QERP_PROFILE_DIR, { ...opts, channel: 'chrome' }); }
  catch { ctx = await chromium.launchPersistentContext(QERP_PROFILE_DIR, opts); }

  let current = '(init)';
  const byModule: Record<string, Record<string, EpInfo>> = {};
  const seenGlobal = new Set<string>();
  const attach = (page: Page) => {
    page.on('response', async (res) => {
      const u = res.url();
      if (!u.includes('/biz/')) return;
      const p = u.replace(BASE_URL, '').split('?')[0];
      const key = current + ' ' + p;
      if (seenGlobal.has(key)) return;
      seenGlobal.add(key);
      if (!(res.headers()['content-type'] || '').includes('json')) return;
      try {
        const j = await res.json() as Record<string, unknown>;
        const arr = Array.isArray(j?.result) ? j.result : (Array.isArray(j?.data) ? j.data : null);
        (byModule[current] ??= {})[p] = {
          count: arr ? arr.length : null,
          keys: arr ? Object.keys((arr[0] as object) || {}).slice(0, 28) : Object.keys((j.result ?? j) as object).slice(0, 28),
          sample: arr ? arr.slice(0, 1) : (typeof j.result === 'object' ? j.result : j),
        };
      } catch { /* bỏ qua */ }
    });
  };

  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    attach(page);
    await page.goto(INVENTORY_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);
    if (isLogin(page.url())) { await autoLoginWithCredentials(ctx); await page.waitForTimeout(2000); }

    for (const mod of MODULES) {
      current = mod;
      try {
        await page.goto(`${BASE_URL}/views/`, { waitUntil: 'domcontentloaded', timeout: 25_000 }).catch(() => {});
        await page.waitForTimeout(1500);
        const top = page.locator(`text="${mod}"`).first();
        if (await top.count() === 0) { byModule[mod] = { _note: { count: null, keys: ['MENU_NOT_FOUND'], sample: null } }; continue; }
        await top.click({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(2000);
        // click 3 sub-item đầu (leaf) để vào trang con → kích API
        const leaves = page.locator('.el-menu--inline .el-menu-item:visible, .el-menu-item.is-active ~ .el-menu-item:visible, .el-menu-item:visible');
        const nLeaf = Math.min(await leaves.count(), 4);
        for (let i = 0; i < nLeaf; i++) {
          try { await leaves.nth(i).click({ timeout: 2500 }); await page.waitForTimeout(2800); } catch { /* */ }
        }
      } catch { /* module loi → bo qua */ }
    }

    const out = {
      capturedAt: new Date().toISOString(),
      loggedIn: !isLogin(page.url()),
      modules: Object.fromEntries(Object.entries(byModule).map(([m, eps]) => [m, {
        endpointCount: Object.keys(eps).length,
        endpoints: eps,
      }])),
    };
    const file = path.resolve(__dirname, '../../data/qerp-crawl-recon.json');
    await fs.writeFile(file, JSON.stringify(out, null, 2), 'utf8');
    console.log(`\n✅ CRAWL XONG. Module: ${Object.keys(byModule).join(', ')}`);
    for (const [m, eps] of Object.entries(byModule)) console.log(`   ${m}: ${Object.keys(eps).length} endpoint`);
    console.log(`   Đã lưu: ${file}`);
  } catch (e) {
    console.error('Crawl lỗi:', (e as Error).message);
  } finally {
    await ctx.close().catch(() => {});
    process.exit(0);
  }
})();
