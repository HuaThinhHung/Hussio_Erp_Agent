import cron from 'node-cron';
import axios from 'axios';
import { sendDirectReport } from '../lib/telegramBot';
import { collectAll } from '../services/collectService';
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
// JOB 0 (CHÍNH): Quét Q-ERP → cập nhật website → báo cáo
//   08:00 sáng, THỨ 2 → THỨ 7 (giờ Hà Nội). Chủ nhật nghỉ.
//   cron '0 8 * * 1-6'  → 1=Thứ 2 ... 6=Thứ 7 (0/7 = Chủ nhật, bỏ qua)
// ════════════════════════════════════════════════════════
cron.schedule('0 8 * * 1-6', async () => {
  logger.info('[Cron] 08:00 (T2–T7) — Quét Q-ERP + cập nhật website + gửi báo cáo...');
  try {
    // 1) Kiểm tra phiên đăng nhập Q-ERP trước khi quét
    const health = await validateCookieHealth();
    if (!health.valid) {
      await sendTelegram(`🔔 *[CẢNH BÁO PHIÊN ĐĂNG NHẬP Q-ERP]*\n\nPhiên đăng nhập Q-ERP đã hết hạn hoặc không khả dụng nên KHÔNG quét được sáng nay.\nChi tiết: _${health.error}_\n\n👉 Vui lòng chạy trên máy chủ:\n\`npm run qerp:login\`\n(hoặc bấm nút "Đăng nhập Q-ERP" trên web) để khôi phục quét tự động.`);
      logger.error(`[Cron] Cookie Q-ERP không hợp lệ: ${health.error}`);
      // Vẫn gửi báo cáo từ snapshot gần nhất để website/sếp còn số liệu cũ
      await sendDirectReport().catch(() => { /* bỏ qua nếu chưa có snapshot */ });
      return;
    }

    // 2) Quét tồn kho + đọc doanh thu Google Sheet → LƯU SNAPSHOT
    //    (đây chính là bước "báo lại cho website" — Dashboard luôn đọc snapshot mới nhất)
    const { errors } = await collectAll();
    if (errors.length) {
      logger.warn('[Cron] Quét hoàn tất kèm cảnh báo:', errors.join('; '));
      const scraperFailed = errors.some((e) => e.includes('Tồn kho') || e.includes('scrape') || e.includes('Lỗi'));
      if (scraperFailed) {
        await sendTelegram(`⚠️ *[CẢNH BÁO QUÉT Q-ERP]*\n\nQuá trình quét kho sáng nay gặp lỗi:\n${errors.map((e) => `- ${e}`).join('\n')}\n\nVui lòng kiểm tra kết nối mạng hoặc phiên đăng nhập.`);
      }
    } else {
      logger.info('[Cron] Quét + cập nhật website lúc 08:00 thành công.');
    }

    // 3) Gửi báo cáo tổng hợp qua Telegram (phản ánh số liệu vừa quét)
    await sendDirectReport();
    logger.info('[Cron] Đã gửi báo cáo tổng hợp 08:00.');
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error('[Cron] Lỗi job quét sáng 08:00:', error);
    await sendTelegram(`❌ *[LỖI HỆ THỐNG]*\nJob quét Q-ERP 08:00 (T2–T7) gặp lỗi nghiêm trọng:\n\`${errMsg}\``);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════
// JOB 1: Cảnh báo SKU sắp hết — mỗi 4 tiếng (đọc snapshot Q-ERP đã phân loại)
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
  logger.info('   • 08:00 Thứ 2→Thứ 7  — Quét Q-ERP → cập nhật website + báo cáo Telegram');
  logger.info('   • Mỗi 4 tiếng         — Cảnh báo SKU sắp hết (từ snapshot)');
}
