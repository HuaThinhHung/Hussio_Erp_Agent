/**
 * deploy-online.cjs — Đưa HUSSIO ERP ra internet (đường hầm Cloudflare) + tự gửi link vào Telegram.
 * Chạy: node deploy-online.cjs   (hoặc bấm deploy-online.bat)
 * Yêu cầu: app đang chạy (start.bat / start-prod.bat) ở cổng 3000.
 */
const { spawn } = require('child_process');
const fs   = require('fs');
const path = require('path');
const https = require('https');

// ── Đọc cấu hình từ backend/.env (token Telegram + mật khẩu app) ──
const env = {};
try {
  fs.readFileSync(path.join(__dirname, 'backend', '.env'), 'utf8')
    .split(/\r?\n/).forEach((l) => {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/i);
      if (m) env[m[1]] = m[2];
    });
} catch { /* không đọc được .env vẫn chạy, chỉ không gửi Telegram */ }

const TOKEN    = env.TELEGRAM_BOT_TOKEN;
const CHAT_IDS = (env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
const CODE     = env.APP_ACCESS_CODE || '';
const PORT     = process.env.PORT_FE || '3000';

function sendTelegram(text) {
  if (!TOKEN || !CHAT_IDS.length) { console.log('(Telegram chưa cấu hình — bỏ qua gửi link)'); return; }
  for (const chat of CHAT_IDS) {
    const data = JSON.stringify({ chat_id: chat, text, parse_mode: 'Markdown', disable_web_page_preview: true });
    const req = https.request({
      hostname: 'api.telegram.org', path: `/bot${TOKEN}/sendMessage`, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, () => {});
    req.on('error', () => {});
    req.write(data); req.end();
  }
}

console.log('🚀 Đang đưa HUSSIO ERP ra internet (Cloudflare Tunnel)...');
const cf = spawn('npx', ['-y', 'cloudflared', 'tunnel', '--url', `http://localhost:${PORT}`], { shell: true });

let sent = false;
function handle(buf) {
  const s = buf.toString();
  process.stdout.write(s);
  const m = s.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (m && !sent) {
    sent = true;
    const url = m[0];
    console.log(`\n==================================================`);
    console.log(`  LINK ONLINE:  ${url}`);
    console.log(`  Mật khẩu:     ${CODE || '(không đặt)'}`);
    console.log(`==================================================\n`);
    sendTelegram(
      `🌐 *HUSSIO ERP — Link xem online*\n${url}\n\n` +
      (CODE ? `🔑 Mật khẩu: \`${CODE}\`\n` : '') +
      `_Link tạm — sẽ đổi khi khởi động lại máy/tunnel._`
    );
  }
}
cf.stdout.on('data', handle);
cf.stderr.on('data', handle);
cf.on('exit', (c) => { console.log(`Tunnel đã đóng (mã ${c}).`); process.exit(c || 0); });
