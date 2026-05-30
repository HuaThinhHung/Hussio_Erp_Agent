/**
 * ============================================================
 * /api/erp — chỉ còn các route Telegram (báo cáo / test)
 * ============================================================
 * Lưu ý: toàn bộ route gọi API Glink WMS trả phí (inventory/orders/
 * inbound/products/warehouses/carriers/summary) ĐÃ GỠ — hệ thống
 * chuyển sang snapshot scrape + Google Sheet (xem routes/data.ts).
 * Giữ lại 2 route Telegram vì frontend + nút dashboard đang dùng.
 * ============================================================
 */
import { Router, Request, Response } from 'express';
import { sendDirectReport } from '../lib/telegramBot';

const router = Router();

// POST /api/erp/report/trigger — kích hoạt gửi báo cáo Telegram thủ công
router.post('/report/trigger', async (_req: Request, res: Response) => {
  try {
    await sendDirectReport();
    return res.json({ success: true, message: 'Đã gửi báo cáo qua Telegram thành công' });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// POST /api/erp/test/telegram — gửi tin nhắn test Telegram
router.post('/test/telegram', async (req: Request, res: Response) => {
  const token  = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return res.status(400).json({ success: false, error: 'TELEGRAM_BOT_TOKEN hoặc TELEGRAM_CHAT_ID chưa cấu hình trong .env' });
  }

  try {
    const axios = (await import('axios')).default;
    const message = req.body?.message || `🧪 *Test từ HUSSIO ERP Agent*\n\n✅ Kết nối Telegram hoạt động bình thường.\n_${new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}_`;

    const result = await axios.post(
      `https://api.telegram.org/bot${token}/sendMessage`,
      { chat_id: chatId, text: message, parse_mode: 'Markdown' },
      { timeout: 10000 }
    );

    return res.json({ success: true, message: 'Đã gửi tin nhắn Telegram thành công', messageId: result.data?.result?.message_id });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
