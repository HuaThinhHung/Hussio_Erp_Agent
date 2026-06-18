/**
 * openProfile.ts — Mở 1 cửa sổ Chrome với 1 profile Q-ERP cho người xem (KHÔNG quét).
 * Dùng:  ts-node openProfile.ts <đường-dẫn-profile> [nhãn]
 * Giữ cửa sổ mở ~20 phút để người dùng tự xem/so sánh dữ liệu rồi đóng.
 */
import '../loadEnv';
import { chromium } from 'playwright';

const dir   = process.argv[2];
const label = process.argv[3] || dir;
const URL   = process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com';

(async () => {
  if (!dir) { console.error('Thiếu đường dẫn profile'); process.exit(1); }
  console.log(`\n🪟 Mở cửa sổ cho: ${label}\n   Profile: ${dir}`);
  const opts = {
    headless: false,
    viewport: null as null,
    args: ['--disable-blink-features=AutomationControlled', '--no-sandbox', '--disable-setuid-sandbox', '--start-maximized'],
  };
  let ctx;
  try { ctx = await chromium.launchPersistentContext(dir, { ...opts, channel: 'chrome' }); }
  catch { ctx = await chromium.launchPersistentContext(dir, opts); }
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(URL).catch(() => {});
  console.log(`   → Đã mở ${label}. Cứ xem thoải mái, cửa sổ giữ ~20 phút.`);
  await page.waitForTimeout(20 * 60 * 1000).catch(() => {});
  await ctx.close().catch(() => {});
  process.exit(0);
})().catch((e) => { console.error('❌ Lỗi:', e.message); process.exit(1); });
