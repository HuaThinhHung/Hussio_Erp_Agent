/**
 * ============================================================
 * Scheduler — Báo cáo Telegram 3 khung giờ cố định
 * ============================================================
 * Lịch gửi (giờ Việt Nam, Thứ 2 → Thứ 7):
 *
 *  ☀️  08:00 — Báo cáo đầu ngày
 *              Quét Q-ERP mới nhất → cập nhật website → gửi báo cáo đầy đủ
 *
 *  🌤️  12:00 — Cập nhật giữa ngày
 *              Đọc doanh thu live từ Google Sheet → gửi tóm tắt nhanh
 *
 *  🌙  17:00 — Tổng kết cuối ngày
 *              Snapshot mới nhất → gửi báo cáo + danh sách đầy đủ hàng sắp hết
 *
 * Chủ nhật: nghỉ, không gửi.
 * ============================================================
 */
import cron from 'node-cron';
import axios from 'axios';
import { sendDirectReport } from '../lib/telegramBot';
import { collectAll, collectRevenue } from '../services/collectService';
import { validateCookieHealth } from '../lib/qerpScraper';
import { cleanOldSnapshots } from '../services/storageService';
import { logger } from '../lib/logger';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_IDS  = (process.env.TELEGRAM_CHAT_ID || '')
  .split(',').map((s) => s.trim()).filter(Boolean);

async function sendAlert(message: string) {
  if (!TELEGRAM_BOT_TOKEN || TELEGRAM_CHAT_IDS.length === 0) return;
  for (const chatId of TELEGRAM_CHAT_IDS) {
    try {
      await axios.post(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
        { chat_id: chatId, text: message, parse_mode: 'Markdown' },
        { timeout: 10_000 }
      );
    } catch (err) {
      logger.error(`[Telegram] Gửi cảnh báo tới ${chatId} thất bại:`, err);
    }
  }
}

// ════════════════════════════════════════════════════════════
// ☀️  JOB 1 — 08:00  Báo cáo đầu ngày  (Thứ 2 → Thứ 7)
//   Quét Q-ERP + đọc Sheet → lưu snapshot → gửi báo cáo
// ════════════════════════════════════════════════════════════
cron.schedule('0 8 * * 1-6', async () => {
  logger.info('[Cron 08:00] ☀️ Báo cáo đầu ngày — bắt đầu quét Q-ERP...');
  try {
    // Kiểm tra phiên Q-ERP
    const health = await validateCookieHealth();
    if (!health.valid) {
      await sendAlert(
        `🔔 *[CẢNH BÁO PHIÊN Q-ERP — 8h]*\n\nPhiên đăng nhập hết hạn, không quét được.\n` +
        `Chi tiết: _${health.error}_\n\n👉 Bấm *"Đăng nhập Q-ERP"* trên web hoặc chạy \`npm run qerp:login\`.`
      );
      logger.error(`[Cron 08:00] Phiên Q-ERP hết hạn: ${health.error}`);
      // Vẫn gửi báo cáo từ snapshot cũ
      await sendDirectReport('morning').catch(() => {});
      return;
    }

    // Quét + đọc Sheet → lưu snapshot
    const { errors } = await collectAll();
    if (errors.length) {
      const scraperFailed = errors.some((e) => /tồn kho|scrape|lỗi/i.test(e));
      if (scraperFailed) {
        await sendAlert(
          `⚠️ *[CẢNH BÁO QUÉT 8h]*\n${errors.map((e) => `- ${e}`).join('\n')}\n\n` +
          `_Báo cáo dùng dữ liệu snapshot gần nhất._`
        );
      }
    }

    // Gửi báo cáo đầu ngày
    await sendDirectReport('morning');
    logger.info('[Cron 08:00] ✅ Đã gửi báo cáo đầu ngày.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error('[Cron 08:00] Lỗi:', error);
    await sendAlert(`❌ *[LỖI HỆ THỐNG 8h]*\n\`${msg}\``);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════════
// 🌤️  JOB 2 — 12:00  Cập nhật giữa ngày  (Thứ 2 → Thứ 7)
//   Đọc doanh thu live từ Google Sheet → gửi báo cáo giữa ngày
// ════════════════════════════════════════════════════════════
cron.schedule('0 12 * * 1-6', async () => {
  logger.info('[Cron 12:00] 🌤️ Cập nhật giữa ngày...');
  try {
    // Chỉ đọc doanh thu mới từ Sheet (không quét Q-ERP — tốn thời gian)
    await collectRevenue().catch((e) => {
      logger.warn(`[Cron 12:00] Đọc Sheet lỗi: ${(e as Error).message}`);
    });

    await sendDirectReport('midday');
    logger.info('[Cron 12:00] ✅ Đã gửi cập nhật giữa ngày.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error('[Cron 12:00] Lỗi:', error);
    await sendAlert(`❌ *[LỖI HỆ THỐNG 12h]*\n\`${msg}\``);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════════
// 🌙  JOB 3 — 17:00  Tổng kết cuối ngày  (Thứ 2 → Thứ 7)
//   Snapshot mới nhất → gửi báo cáo đầy đủ + danh sách hàng nguy cấp
// ════════════════════════════════════════════════════════════
cron.schedule('0 17 * * 1-6', async () => {
  logger.info('[Cron 17:00] 🌙 Tổng kết cuối ngày...');
  try {
    // Đọc doanh thu mới nhất từ Sheet trước khi tổng kết
    await collectRevenue().catch((e) => {
      logger.warn(`[Cron 17:00] Đọc Sheet lỗi: ${(e as Error).message}`);
    });

    // Gửi báo cáo tổng kết (evening session — hiện đủ hàng sắp hết)
    await sendDirectReport('evening');
    logger.info('[Cron 17:00] ✅ Đã gửi tổng kết cuối ngày.');
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error('[Cron 17:00] Lỗi:', error);
    await sendAlert(`❌ *[LỖI HỆ THỐNG 17h]*\n\`${msg}\``);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════════
// 🗑️  JOB 4 — 02:00 Chủ Nhật  Dọn snapshot cũ > 90 ngày
// ════════════════════════════════════════════════════════════
cron.schedule('0 2 * * 0', async () => {
  logger.info('[Cron Cleanup] 🗑️ Dọn snapshot cũ hơn 90 ngày...');
  try {
    const count = await cleanOldSnapshots(90);
    logger.info(`[Cron Cleanup] ✅ Đã xoá ${count} snapshot.`);
  } catch (error) {
    logger.error('[Cron Cleanup] Lỗi:', error);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ─── Export ──────────────────────────────────────────────────
export function startScheduler() {
  logger.info('✅ Scheduler khởi động — 3 khung giờ báo cáo (T2→T7):');
  logger.info('   ☀️  08:00 — Báo cáo đầu ngày   (quét Q-ERP + Sheet → full report)');
  logger.info('   🌤️  12:00 — Cập nhật giữa ngày  (đọc Sheet → full report)');
  logger.info('   🌙  17:00 — Tổng kết cuối ngày   (Sheet + kho → full report + hàng nguy cấp đủ)');
  logger.info('   🗑️  02:00 Chủ Nhật — Dọn snapshot cũ > 90 ngày');
}
