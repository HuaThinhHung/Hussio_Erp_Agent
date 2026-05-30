import cron from 'node-cron';
import axios from 'axios';
import { sendDirectReport } from '../lib/telegramBot';
import { collectAll, collectRevenue } from '../services/collectService';
import { validateCookieHealth } from '../lib/qerpScraper';
import { getLatestInventorySnapshot } from '../services/storageService';
import { logger } from '../lib/logger';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
// Hỗ trợ nhiều chat (chat riêng + nhóm), ngăn cách dấu phẩy
const TELEGRAM_CHAT_IDS  = (process.env.TELEGRAM_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);

// ─── Helpers ────────────────────────────────────────────

async function sendTelegram(message: string) {
  if (!TELEGRAM_BOT_TOKEN || TELEGRAM_CHAT_IDS.length === 0) {
    logger.debug('[Telegram] Token/ChatID chưa cấu hình, bỏ qua gửi tin.');
    return;
  }
  for (const chatId of TELEGRAM_CHAT_IDS) {
    try {
      await axios.post(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
        { chat_id: chatId, text: message, parse_mode: 'Markdown' },
        { timeout: 10000 }
      );
    } catch (error) {
      logger.error(`[Telegram] Gửi tin tới ${chatId} thất bại:`, error);
    }
  }
}

// ════════════════════════════════════════════════════════
// JOB 0: Quét Q-ERP tự động & Kiểm tra Cookie — 5:00 AM (Hà Nội)
// ════════════════════════════════════════════════════════
cron.schedule('0 5 * * *', async () => {
  logger.info('[Cron] Khởi động quét Q-ERP tự động lúc 5:00 sáng...');
  try {
    // 1) Kiểm tra sức khoẻ Cookie trước khi cào
    const health = await validateCookieHealth();
    if (!health.valid) {
      const errMsg = `🔔 *[CẢNH BÁO PHIÊN ĐĂNG NHẬP Q-ERP]*\n\nPhiên đăng nhập Q-ERP của hệ thống đã bị hết hạn hoặc không khả dụng.\nChi tiết: _${health.error}_\n\n👉 Vui lòng chạy lại lệnh dưới đây trên máy tính máy chủ:\n\`npm run qerp:login\`\nđể khôi phục hoạt động quét kho tự động!`;
      await sendTelegram(errMsg);
      logger.error(`[Cron] Cookie Q-ERP không hợp lệ: ${health.error}`);
      return;
    }

    // 2) Tiến hành quét và lưu snapshot ngày
    const { errors } = await collectAll();
    if (errors.length) {
      logger.warn('[Cron] Quét Q-ERP hoàn tất với cảnh báo:', errors.join('; '));
      const scraperFailed = errors.some(e => e.includes('Tồn kho') || e.includes('scrape') || e.includes('Lỗi'));
      if (scraperFailed) {
        await sendTelegram(`⚠️ *[CẢNH BÁO QUÉT Q-ERP CHẬM]*\n\nQuá trình quét dữ liệu kho sáng nay gặp lỗi:\n${errors.map(e => `- ${e}`).join('\n')}\n\nVui lòng kiểm tra lại kết nối mạng hoặc phiên đăng nhập.`);
      }
    } else {
      logger.info('[Cron] Quét Q-ERP tự động lúc 5:00 sáng thành công.');
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error('[Cron] Lỗi trong job quét tự động 5h sáng:', error);
    await sendTelegram(`❌ *[LỖI HỆ THỐNG]*\nJob quét Q-ERP tự động 5:00 AM gặp lỗi nghiêm trọng:\n\`${errMsg}\``);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════
// JOB 1: Báo cáo Q-ERP tổng hợp hàng ngày — 8:00 AM (Hà Nội)
// ════════════════════════════════════════════════════════
cron.schedule('0 8 * * *', async () => {
  logger.info('[Cron] Cập nhật doanh thu + Gửi báo cáo Q-ERP hằng ngày lúc 8:00 sáng...');
  try {
    // 1) Cập nhật lại số liệu Doanh thu mới nhất từ Google Sheets (rất nhẹ, thời gian thực)
    await collectRevenue().catch(err => logger.error('[Cron] Lỗi cập nhật doanh thu lúc 8h:', err));
    
    // 2) Gửi báo cáo tổng hợp qua Telegram
    await sendDirectReport();
    logger.info('[Cron] Đã gửi báo cáo tổng hợp 8:00 AM thành công.');
  } catch (error) {
    logger.error('[Cron] Daily report failed:', error);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════
// JOB 2: Cảnh báo SKU sắp hết — mỗi 4 tiếng (đọc snapshot Q-ERP đã phân loại)
// ════════════════════════════════════════════════════════
cron.schedule('0 */4 * * *', async () => {
  logger.info('[Cron] Kiểm tra SKU sắp hết (từ snapshot Q-ERP)...');
  try {
    const snap  = await getLatestInventorySnapshot();
    const items = (snap?.inventory?.items ?? []).filter((i) => i.tag === 'low');

    if (items.length === 0) {
      logger.info('[Cron] Không có SKU sắp hết (hoặc chưa có snapshot tồn kho)');
      return;
    }

    // Nguy cấp nhất lên đầu: ít ngày bán còn lại trước, rồi tồn ít
    const sorted = [...items].sort(
      (a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || a.availableQty - b.availableQty
    );

    const itemList = sorted
      .slice(0, 10)
      .map((item) => {
        const urgency = item.availableQty <= 0 ? '🔴' : (item.daysLeft ?? 0) <= 3 ? '🟠' : '🟡';
        const days    = item.daysLeft && item.daysLeft < 999 ? ` · còn ~${Math.round(item.daysLeft)} ngày` : '';
        return `${urgency} ${item.productName} \`${item.productCode}\`: *${item.availableQty}* cái${days} · bán ${item.sold30 ?? 0}/30N`;
      })
      .join('\n');

    const msg = [
      `⚠️ *Cảnh báo SKU sắp hết — HUSSIO*`,
      ``,
      itemList,
      items.length > 10 ? `\n_...và ${items.length - 10} SKU khác_` : '',
      ``,
      `👉 Cân nhắc nhập bổ sung — đây là hàng còn nhu cầu bán nhưng tồn thấp.`,
    ].filter(Boolean).join('\n');

    await sendTelegram(msg);
    logger.info(`[Cron] Cảnh báo sắp hết: ${items.length} SKU`);
  } catch (error) {
    logger.error('[Cron] Low stock check failed:', error);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ─── Export ──────────────────────────────────────────────

export function startScheduler() {
  logger.info('✅ Scheduler started:');
  logger.info('   • 05:00 AM hàng ngày  — Tự quét Q-ERP + kiểm tra phiên đăng nhập');
  logger.info('   • 08:00 AM hàng ngày  — Cập nhật doanh thu + báo cáo tổng hợp Telegram');
  logger.info('   • Mỗi 4 tiếng         — Cảnh báo SKU sắp hết (từ snapshot)');
}
