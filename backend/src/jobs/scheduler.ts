import cron from 'node-cron';
import axios from 'axios';
import { erpClient } from '../lib/erpClient';
import { sendDirectReport } from '../lib/telegramBot';
import { collectAll } from '../services/collectService';
import { getLatestSnapshot } from '../services/storageService';
import { logger } from '../lib/logger';
import { StockItem } from '../types';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID   = process.env.TELEGRAM_CHAT_ID;

// ─── Helpers ────────────────────────────────────────────

async function sendTelegram(message: string) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
    logger.debug('[Telegram] Token/ChatID chưa cấu hình, bỏ qua gửi tin.');
    return;
  }
  try {
    await axios.post(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      { chat_id: TELEGRAM_CHAT_ID, text: message, parse_mode: 'Markdown' },
      { timeout: 10000 }
    );
  } catch (error) {
    logger.error('[Telegram] Gửi tin thất bại:', error);
  }
}

function formatQty(n: number) {
  return n.toLocaleString('vi-VN');
}

// ════════════════════════════════════════════════════════
// JOB 1: Báo cáo Q-ERP tổng hợp hàng ngày — 8:00 AM (Hà Nội)
// ════════════════════════════════════════════════════════
cron.schedule('0 8 * * *', async () => {
  logger.info('[Cron] Thu thập dữ liệu + báo cáo Q-ERP hằng ngày...');
  try {
    // 1) Thu thập & lưu snapshot ngày (doanh thu Sheet + tồn kho scrape khi có)
    const { errors } = await collectAll();
    if (errors.length) logger.warn('[Cron] Thu thập có cảnh báo:', errors.join('; '));
    // 2) Gửi báo cáo tổng hợp qua Telegram
    await sendDirectReport();
    logger.info('[Cron] Đã thu thập snapshot + gửi báo cáo');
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
    const snap  = await getLatestSnapshot();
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

// ════════════════════════════════════════════════════════
// JOB 3: Nhắc đơn chưa xuất kho — 9:00 AM & 14:00 PM
// ════════════════════════════════════════════════════════
cron.schedule('0 9,14 * * *', async () => {
  logger.info('[Cron] Checking unshipped orders...');
  try {
    const result = await erpClient.getUnshippedOrders() as { list?: unknown[]; totalCount?: number };
    const list  = result?.list ?? [];
    const count = result?.totalCount ?? list.length;

    if (count === 0) {
      logger.info('[Cron] Không có đơn tồn đọng');
      return;
    }

    const timeLabel = new Date().getHours() < 12 ? 'Sáng' : 'Chiều';

    const msg = [
      `📬 *[${timeLabel}] Nhắc nhở — Đơn chưa xuất kho*`,
      ``,
      `Hiện có *${formatQty(count)} đơn hàng* đang chờ xuất kho.`,
      ``,
      `👉 Vui lòng kiểm tra và xử lý sớm.`,
    ].join('\n');

    await sendTelegram(msg);
    logger.info(`[Cron] Unshipped reminder: ${count} đơn`);
  } catch (error) {
    logger.error('[Cron] Unshipped orders check failed:', error);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ════════════════════════════════════════════════════════
// JOB 4: Tóm tắt tuần — Thứ 2, 8:30 AM
// ════════════════════════════════════════════════════════
cron.schedule('30 8 * * 1', async () => {
  logger.info('[Cron] Running weekly summary...');
  try {
    const today     = new Date();
    const monday    = new Date(today);
    monday.setDate(today.getDate() - 7);
    const mondayStr = monday.toISOString().split('T')[0];
    const sundayStr = new Date(today.getTime() - 86_400_000).toISOString().split('T')[0];

    // Lấy đơn hoàn thành trong tuần
    const completedResult = await erpClient.getOrders({
      orderStatus: 'COMPLETED',
      startTime: `${mondayStr} 00:00:00`,
      endTime:   `${sundayStr} 23:59:59`,
    }) as { list?: unknown[]; totalCount?: number };

    const completedCount = completedResult?.totalCount ?? completedResult?.list?.length ?? 0;

    // Tồn kho thấp hiện tại
    const lowStockItems: StockItem[] = await erpClient.getLowStockItems(10);

    const msg = [
      `📅 *Tóm tắt tuần — HUSSIO (${mondayStr} → ${sundayStr})*`,
      ``,
      `✅ *Đơn hoàn thành:* ${formatQty(completedCount)} đơn`,
      `⚠️ *SKU tồn kho thấp (≤10):* ${lowStockItems.length} SKU`,
      ``,
      `_Chúc cả team một tuần làm việc hiệu quả!_ 💪`,
    ].join('\n');

    await sendTelegram(msg);
    logger.info('[Cron] Weekly summary sent');
  } catch (error) {
    logger.error('[Cron] Weekly summary failed:', error);
  }
}, { timezone: 'Asia/Ho_Chi_Minh' });

// ─── Export ──────────────────────────────────────────────

export function startScheduler() {
  logger.info('✅ Scheduler started:');
  logger.info('   • 08:00 AM hàng ngày  — Báo cáo Q-ERP tổng hợp');
  logger.info('   • Mỗi 4 tiếng         — Kiểm tra tồn kho thấp');
  logger.info('   • 09:00 & 14:00       — Nhắc đơn chưa xuất kho');
  logger.info('   • Thứ 2 08:30         — Tóm tắt tuần');
}
