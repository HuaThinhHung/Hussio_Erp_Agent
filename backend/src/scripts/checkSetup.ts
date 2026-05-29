/**
 * ============================================================
 * setup:check — Kiểm tra .env đã đủ credentials chưa
 * ============================================================
 * Chạy:  npm run setup:check
 *
 * Không gọi mạng — chỉ đọc backend/.env và báo cáo biến nào
 * đã điền / còn thiếu (placeholder). Exit code 1 nếu thiếu
 * biến CRITICAL để CI/script khác có thể dừng sớm.
 * ============================================================
 */
import * as dotenv from 'dotenv';
import * as path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

type Group = 'critical' | 'optional';

interface EnvCheck {
  key: string;
  group: Group;
  secret: boolean;
  hint: string;
}

const CHECKS: EnvCheck[] = [
  // ── CRITICAL — bắt buộc để agent + Q-ERP chạy ──
  { key: 'ANTHROPIC_API_KEY',  group: 'critical', secret: true,  hint: 'console.anthropic.com/settings/keys → Create Key' },
  { key: 'QERP_PARTNER_KEY',   group: 'critical', secret: true,  hint: 'Liên hệ 800best support (partnerKey để ký MD5)' },
  { key: 'QERP_CUSTOMER_CODE', group: 'critical', secret: false, hint: 'Mã khách hàng HUSSIO trong hệ thống QianYi WMS' },
  { key: 'QERP_PARTNER_ID',    group: 'critical', secret: false, hint: '"GLINK" (prod) | "GLINKTEST" (test)' },
  { key: 'QERP_BASE_URL',      group: 'critical', secret: false, hint: 'asia.qianyierp.com (chỉ domain, không https://)' },
  { key: 'CLAUDE_MODEL',       group: 'critical', secret: false, hint: 'claude-sonnet-4-6' },

  // ── OPTIONAL — thông báo Telegram / queue ──
  { key: 'TELEGRAM_BOT_TOKEN', group: 'optional', secret: true,  hint: '@BotFather → /newbot (để gửi báo cáo tự động)' },
  { key: 'TELEGRAM_CHAT_ID',   group: 'optional', secret: false, hint: 'Chat ID nhận thông báo' },
  { key: 'REDIS_URL',          group: 'optional', secret: false, hint: 'redis://localhost:6379 (Bull queue, có thể bỏ)' },
];

const PLACEHOLDER_PATTERNS: RegExp[] = [
  /ĐIỀN/i,
  /_VÀO_ĐÂY/i,
  /your[_-].*here/i,
  /^your_/i,
  /_here$/i,
  /x{5,}/i,
];

function isPlaceholder(v: string | undefined): boolean {
  if (!v || !v.trim()) return true;
  return PLACEHOLDER_PATTERNS.some((p) => p.test(v));
}

function mask(v: string): string {
  if (v.length <= 8) return '*'.repeat(v.length);
  return `${v.slice(0, 4)}…${v.slice(-4)} (${v.length} ký tự)`;
}

function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}

function run(): void {
  console.log('\n══════════════════════════════════════════════════════════════');
  console.log('  HUSSIO ERP — Kiểm tra cấu hình .env (setup:check)');
  console.log('══════════════════════════════════════════════════════════════\n');

  let missingCritical = 0;
  let missingOptional = 0;

  for (const group of ['critical', 'optional'] as Group[]) {
    const items = CHECKS.filter((c) => c.group === group);
    console.log(group === 'critical'
      ? '── BẮT BUỘC (CRITICAL) ───────────────────────────────────────'
      : '\n── TÙY CHỌN (OPTIONAL) ───────────────────────────────────────');

    for (const c of items) {
      const raw = process.env[c.key];
      const ok = !isPlaceholder(raw);
      const icon = ok ? '✅' : (group === 'critical' ? '❌' : '⚪');
      const valueText = ok
        ? (c.secret ? mask(raw as string) : (raw as string))
        : `THIẾU — ${c.hint}`;

      console.log(`  ${icon}  ${pad(c.key, 20)} ${valueText}`);

      if (!ok) {
        if (group === 'critical') missingCritical++;
        else missingOptional++;
      }
    }
  }

  console.log('\n══════════════════════════════════════════════════════════════');
  if (missingCritical === 0) {
    console.log('  ✅ Đủ credentials BẮT BUỘC. Chạy tiếp:  npm run test:qerp');
    if (missingOptional > 0) {
      console.log(`  ⚪ Còn ${missingOptional} biến tùy chọn chưa điền (không chặn).`);
    }
    console.log('══════════════════════════════════════════════════════════════\n');
    process.exit(0);
  } else {
    console.log(`  ❌ Còn THIẾU ${missingCritical} biến BẮT BUỘC ở trên.`);
    console.log('     Mở backend/.env, điền giá trị thật, rồi chạy lại lệnh này.');
    console.log('══════════════════════════════════════════════════════════════\n');
    process.exit(1);
  }
}

run();
