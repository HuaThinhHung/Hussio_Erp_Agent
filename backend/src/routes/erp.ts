import { Router, Request, Response } from 'express';
import { erpClient } from '../lib/erpClient';
import { sendDirectReport } from '../lib/telegramBot';
import { StockItem, StockQueryResult } from '../types';

const router = Router();

// ═══════════════════════════════════════════════════════
// INVENTORY — Tồn kho
// ═══════════════════════════════════════════════════════

// GET /api/erp/inventory?productCode=SKU001&warehouseCode=WH01
router.get('/inventory', async (req: Request, res: Response) => {
  try {
    const { productCode, warehouseCode } = req.query as Record<string, string>;
    const data = await erpClient.getInventory({ productCode, warehouseCode });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/inventory/lowstock?threshold=10
router.get('/inventory/lowstock', async (req: Request, res: Response) => {
  try {
    const threshold = parseInt(req.query.threshold as string) || 10;
    const data = await erpClient.getLowStockItems(threshold);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/inventory/location?productCode=SKU001&warehouseCode=WH01
router.get('/inventory/location', async (req: Request, res: Response) => {
  try {
    const { productCode, warehouseCode } = req.query as Record<string, string>;
    const data = await erpClient.getLocationStock({ productCode, warehouseCode });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/inventory/log?productCode=SKU001&startTime=2024-01-01 00:00:00
router.get('/inventory/log', async (req: Request, res: Response) => {
  try {
    const { productCode, warehouseCode, startTime, endTime } = req.query as Record<string, string>;
    const data = await erpClient.getStockLog({ productCode, warehouseCode, startTime, endTime });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// OUTBOUND ORDERS — Đơn xuất kho
// ═══════════════════════════════════════════════════════

// GET /api/erp/orders?orderStatus=WAIT_SHIP&startTime=...&endTime=...
router.get('/orders', async (req: Request, res: Response) => {
  try {
    const { orderStatus, startTime, endTime } = req.query as Record<string, string>;
    const data = await erpClient.getOrders({ orderStatus, startTime, endTime });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/orders/unshipped
router.get('/orders/unshipped', async (_req: Request, res: Response) => {
  try {
    const data = await erpClient.getUnshippedOrders();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/orders/:orderNumber
router.get('/orders/:orderNumber', async (req: Request, res: Response) => {
  try {
    const data = await erpClient.getOrderDetail(req.params.orderNumber);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// POST /api/erp/orders — tạo đơn xuất kho
router.post('/orders', async (req: Request, res: Response) => {
  try {
    const {
      orderNumber, warehouseCode, carrier, shippingService,
      recipientName, recipientPhone, address, city, state,
      zipCode, countryCode, items, remark,
    } = req.body;

    if (!orderNumber || !warehouseCode || !carrier || !recipientName || !address || !city || !state || !zipCode || !countryCode || !items) {
      return res.status(400).json({ success: false, error: 'Thiếu thông tin bắt buộc: orderNumber, warehouseCode, carrier, recipientName, address, city, state, zipCode, countryCode, items' });
    }

    const now = new Date().toISOString().replace('Z', '+0000');
    const data = await erpClient.createOrder({
      customerCode: process.env.QERP_CUSTOMER_CODE || '',
      orderNumber,
      warehouseCode,
      orderTime: now,
      carrier,
      shippingService: shippingService || 'STD',
      shippingLabelSource: 'WMS_GEN',
      shipTo: {
        name: recipientName,
        mobilePhone: recipientPhone || '',
        street1: address,
        city,
        state,
        zipCode,
        countryCode,
      },
      items,
      remark,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// DELETE /api/erp/orders/:orderNumber — hủy đơn
router.delete('/orders/:orderNumber', async (req: Request, res: Response) => {
  try {
    const { reason } = req.body;
    const data = await erpClient.cancelOrder(req.params.orderNumber, reason);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// INBOUND ORDERS (ASN) — Đơn nhập kho
// ═══════════════════════════════════════════════════════

// GET /api/erp/inbound?asnStatus=CREATED&startTime=...
router.get('/inbound', async (req: Request, res: Response) => {
  try {
    const { asnStatus, startTime, endTime } = req.query as Record<string, string>;
    const data = await erpClient.getInboundOrders({ asnStatus, startTime, endTime });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// POST /api/erp/inbound — tạo phiếu nhập kho (ASN)
router.post('/inbound', async (req: Request, res: Response) => {
  try {
    const { warehouseCode, asnNumber, expectedDate, items, remark } = req.body;

    if (!warehouseCode || !asnNumber || !items?.length) {
      return res.status(400).json({ success: false, error: 'Thiếu thông tin bắt buộc: warehouseCode, asnNumber, items' });
    }

    const data = await erpClient.createInboundOrder({
      customerCode: process.env.QERP_CUSTOMER_CODE || '',
      warehouseCode,
      asnNumber,
      expectedDate,
      items,
      remark,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// DELETE /api/erp/inbound/:asnNumber — hủy ASN
router.delete('/inbound/:asnNumber', async (req: Request, res: Response) => {
  try {
    const { reason } = req.body;
    const data = await erpClient.cancelInboundOrder(req.params.asnNumber, reason);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// PRODUCTS — Sản phẩm
// ═══════════════════════════════════════════════════════

// GET /api/erp/products?productCode=SKU001&productName=áo+sơ+mi
router.get('/products', async (req: Request, res: Response) => {
  try {
    const { productCode, productName } = req.query as Record<string, string>;
    const data = await erpClient.getProducts({ productCode, productName });
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// WAREHOUSE & CARRIER — Kho & Vận chuyển
// ═══════════════════════════════════════════════════════

// GET /api/erp/warehouses
router.get('/warehouses', async (_req: Request, res: Response) => {
  try {
    const data = await erpClient.getWarehouseList();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/carriers
router.get('/carriers', async (_req: Request, res: Response) => {
  try {
    const data = await erpClient.getCarrierList();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// SUMMARY — Dashboard tổng hợp Q-ERP
// ═══════════════════════════════════════════════════════

// GET /api/erp/summary — tổng hợp dữ liệu Q-ERP cho dashboard
router.get('/summary', async (_req: Request, res: Response) => {
  try {
    const [invRes, ordRes] = await Promise.allSettled([
      erpClient.getInventory({}),
      erpClient.getUnshippedOrders(),
    ]);

    let totalSkus = 0, totalQty = 0, totalAvailable = 0;
    let totalFrozen = 0, totalOnway = 0, totalDamaged = 0, lowStockCount = 0;

    if (invRes.status === 'fulfilled') {
      const raw = invRes.value as StockQueryResult | StockItem[];
      const list: StockItem[] = Array.isArray(raw) ? raw : ((raw as StockQueryResult)?.list ?? []);
      totalSkus = list.length;
      for (const item of list) {
        totalQty       += item.totalQty     || 0;
        totalAvailable += item.availableQty || 0;
        totalFrozen    += item.frozenQty    || 0;
        totalOnway     += item.onwayQty     || 0;
        totalDamaged   += item.damagedQty   || 0;
        if ((item.availableQty || 0) <= 15) lowStockCount++;
      }
    }

    let unshippedCount = 0;
    if (ordRes.status === 'fulfilled') {
      const data = ordRes.value as { list?: unknown[]; totalCount?: number };
      unshippedCount = data?.totalCount ?? data?.list?.length ?? 0;
    }

    return res.json({
      success: true,
      data: {
        inventory: { totalSkus, totalQty, totalAvailable, totalFrozen, totalOnway, totalDamaged, lowStockCount },
        orders:    { unshippedCount },
        timestamp: new Date().toISOString(),
        qerpConnected: invRes.status === 'fulfilled',
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// GET /api/erp/test-connection — kiểm tra kết nối Q-ERP thực tế
router.get('/test-connection', async (_req: Request, res: Response) => {
  try {
    await erpClient.getCarrierList();
    return res.json({ success: true, message: '✅ Kết nối Q-ERP Glink WMS thành công!' });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

// ═══════════════════════════════════════════════════════
// REPORT & TEST — Báo cáo & kiểm tra kết nối
// ═══════════════════════════════════════════════════════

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
