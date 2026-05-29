/**
 * qerp:login — Đăng nhập Q-ERP 1 lần vào profile Chrome riêng (lưu đầy đủ phiên).
 * Chạy:  npm run qerp:login
 *
 * Mở Chrome thật → Hưng đăng nhập asia.qianyierp.com.
 * CHỜ tới khi vào được trang thật (KHÔNG phải login/register) mới báo lưu.
 * Profile tự lưu khi đóng cửa sổ → scraper mở lại là có nguyên phiên.
 */
import '../loadEnv';
import { launchQerpContext } from '../lib/qerpScraper';

const LOGIN_URL = process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com';

(async () => {
  console.log('\n🔐 Đang mở Chrome...');
  console.log('   → Vui lòng ĐĂNG NHẬP Q-ERP (asia.qianyierp.com).');
  console.log('   → ĐỪNG đóng cửa sổ — hệ thống tự nhận khi đăng nhập xong.\n');

  const ctx  = await launchQerpContext(false);
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(LOGIN_URL).catch(() => {});

  // Chờ tới khi vào TRANG THẬT (không phải login/register) — poll mỗi 2s, tối đa 15 phút.
  let loggedIn = false;
  for (let i = 0; i < 450; i++) {
    await page.waitForTimeout(2000);
    let url = '';
    try { url = page.url(); } catch { break; }                       // tab đã đóng
    if (/\/views\//.test(url) && !/\/views\/(login|register)/.test(url)) { loggedIn = true; break; }
    if (ctx.pages().length === 0) break;
    if (i % 15 === 0 && i > 0) console.log(`   ...vẫn đang chờ đăng nhập (${i * 2}s)`);
  }

  if (loggedIn) {
    await page.waitForTimeout(3000);                                  // để profile ghi phiên
    console.log('\n✅ ĐÃ LƯU phiên đăng nhập (profile Chrome).');
    console.log('   Giờ chạy:  npm run qerp:scrape\n');
  } else {
    console.log('\n⚠️ Chưa vào được trang chính. Chạy lại: npm run qerp:login\n');
  }

  await ctx.close();   // persistent context lưu profile khi đóng
  process.exit(0);
})().catch((e) => { console.error('❌ Lỗi:', e.message); process.exit(1); });
