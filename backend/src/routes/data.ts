/**
 * ============================================================
 * /api/data — Dữ liệu tổng hợp cho dashboard (pivot snapshot)
 * ============================================================
 * Nguồn: Google Sheet (doanh thu, read-only) + snapshot Q-ERP scrape.
 * Dashboard đọc từ đây thay vì gọi API Q-ERP trả phí.
 * ============================================================
 */
import { Router, Request, Response } from 'express';
import { fetchRevenue, computeProfitLoss, fetchMonthlyTrend } from '../lib/sheetClient';
import { collectAll, collectInventory, collectRevenue } from '../services/collectService';
import { runAiAnalysis } from '../services/analysisService';
import { scrapeInventory, hasQerpAuth } from '../lib/qerpScraper';
import { startQerpLogin, getLoginState } from '../services/qerpLoginService';
import { buildPurchaseAdvisory } from '../services/advisorService';
import {
  getLatestSnapshot,
  getLatestInventorySnapshot,
  getSnapshot,
  getRecentSnapshots,
  listSnapshotDates,
  InventoryData,
  InventoryItem,
} from '../services/storageService';

const router = Router();

/** Gọn 1 item cho client (bỏ field thừa) */
function slimItem(i: InventoryItem) {
  return {
    productCode: i.productCode, productName: i.productName,
    color: i.color, size: i.size,
    availableQty: i.availableQty, totalQty: i.totalQty, onwayQty: i.onwayQty,
    avgDailySales: i.avgDailySales ?? 0, sold30: i.sold30 ?? 0,
    daysLeft: i.daysLeft ?? 0, ageDays: i.ageDays ?? 0,
    costPrice: i.costPrice ?? 0, stockValue: i.stockValue ?? 0, tag: i.tag,
  };
}

/**
 * "Tổng hợp gọi vào website": KPIs tồn kho + các danh sách xếp hạng
 * (bán chạy / cần nhập gấp / vốn đọng / hàng mới) từ snapshot mới nhất.
 */
function buildInventoryAnalysis(inv: InventoryData) {
  const items = inv.items ?? [];
  const bySoldDesc  = (a: InventoryItem, b: InventoryItem) => (b.sold30 ?? 0) - (a.sold30 ?? 0);
  const byValueDesc = (a: InventoryItem, b: InventoryItem) => (b.stockValue ?? 0) - (a.stockValue ?? 0);
  const byUrgency   = (a: InventoryItem, b: InventoryItem) =>
    (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || (b.sold30 ?? 0) - (a.sold30 ?? 0);
  const byNewest    = (a: InventoryItem, b: InventoryItem) => (a.ageDays ?? 9999) - (b.ageDays ?? 9999);

  return {
    warehouseCode:  inv.warehouseCode,
    totalSkus:      inv.totalSkus,
    totalQty:       inv.totalQty,
    totalAvailable: inv.totalAvailable,
    totalOnway:     inv.totalOnway,
    totalStockValue: inv.totalStockValue,
    deadStockValue: inv.deadStockValue,
    deadStockPct:   inv.totalStockValue > 0 ? Math.round((inv.deadStockValue / inv.totalStockValue) * 1000) / 10 : 0,
    hotCount:       inv.hotCount,
    newCount:       inv.newCount,
    slowCount:      inv.slowCount,
    lowStockCount:  inv.lowStockCount,
    normalCount:    Math.max(items.length - inv.hotCount - inv.newCount - inv.slowCount - inv.lowStockCount, 0),
    bestSellers: items.filter((i) => i.tag === 'hot').sort(bySoldDesc).slice(0, 24).map(slimItem),
    restock:     items.filter((i) => i.tag === 'low').sort(byUrgency).slice(0, 40).map(slimItem),
    deadStock:   items.filter((i) => i.tag === 'slow').sort(byValueDesc).slice(0, 40).map(slimItem),
    newArrivals: items.filter((i) => i.tag === 'new').sort(byNewest).slice(0, 24).map(slimItem),
  };
}

const REVENUE_MONTH = process.env.GOOGLE_SHEET_REVENUE_MONTH || '';

/** GET /api/data/latest — snapshot mới nhất (doanh thu + tồn kho + AI) */
router.get('/latest', async (_req: Request, res: Response) => {
  try {
    const snap = await getLatestSnapshot();
    res.json({ success: true, data: snap });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/inventory-analysis — phân loại hàng hoá (hot/new/chậm/sắp hết + vốn đọng) */
router.get('/inventory-analysis', async (_req: Request, res: Response) => {
  try {
    const snap = await getLatestInventorySnapshot();
    if (!snap?.inventory) {
      return res.json({ success: true, data: null, message: 'Chưa có dữ liệu tồn kho. Chạy quét Q-ERP trước.' });
    }
    return res.json({ success: true, data: { scrapedAt: snap.scrapedAt, ...buildInventoryAnalysis(snap.inventory) } });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/inventory-trend?days=60 — xu hướng giá trị tồn / vốn đọng / sắp hết theo ngày */
router.get('/inventory-trend', async (req: Request, res: Response) => {
  try {
    const days  = parseInt(req.query.days as string) || 60;
    const snaps = await getRecentSnapshots(days);
    const data  = snaps
      .filter((s) => s.inventory && s.inventory.totalSkus > 0)
      .map((s) => ({
        date:           s.date,
        stockValue:     s.inventory!.totalStockValue,
        deadStockValue: s.inventory!.deadStockValue,
        totalSkus:      s.inventory!.totalSkus,
        lowStockCount:  s.inventory!.lowStockCount,
        slowCount:      s.inventory!.slowCount,
      }));
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/inventory-full — toàn bộ SKU (slim) từ snapshot tồn kho gần nhất */
router.get('/inventory-full', async (_req: Request, res: Response) => {
  try {
    const snap = await getLatestInventorySnapshot();
    if (!snap?.inventory) {
      return res.json({ success: true, data: null, message: 'Chưa có dữ liệu tồn kho. Quét Q-ERP trước.' });
    }
    const inv = snap.inventory;
    return res.json({
      success: true,
      data: {
        scrapedAt:      snap.scrapedAt,
        warehouseCode:  inv.warehouseCode,
        totalSkus:      inv.totalSkus,
        totalQty:       inv.totalQty,
        totalAvailable: inv.totalAvailable,
        totalOnway:     inv.totalOnway,
        lowStockCount:  inv.lowStockCount,
        hotCount:       inv.hotCount,
        newCount:       inv.newCount,
        slowCount:      inv.slowCount,
        items:          (inv.items ?? []).map(slimItem),
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/purchase-advisory — gợi ý nhập/xả hàng (tính bằng công thức, không cần AI) */
router.get('/purchase-advisory', async (_req: Request, res: Response) => {
  try {
    const data = await buildPurchaseAdvisory();
    if (!data) {
      return res.json({ success: true, data: null, message: 'Chưa có dữ liệu tồn kho. Quét Q-ERP trước.' });
    }
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/revenue — đọc doanh thu LIVE từ Google Sheet (read-only) */
router.get('/revenue', async (req: Request, res: Response) => {
  try {
    const gid = (req.query.gid as string) || undefined; // không có → tự dùng tab tháng hiện tại
    const revenue = await fetchRevenue({ gid, month: REVENUE_MONTH || undefined });
    res.json({ success: true, data: revenue });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/monthly-trend — xu hướng doanh thu nhiều tháng + so cùng kỳ 2025 */
router.get('/monthly-trend', async (_req: Request, res: Response) => {
  try {
    const data = await fetchMonthlyTrend();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/pl?month=5 — lời/lỗ từng kênh (doanh thu × tỷ lệ chi phí) */
router.get('/pl', async (req: Request, res: Response) => {
  try {
    const vnMonth = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
    const monthNum = parseInt(req.query.month as string) || vnMonth;
    const pl = await computeProfitLoss({ monthNum }); // revenue tự lấy tab tháng hiện tại
    res.json({ success: true, data: pl });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/trend?days=30 — xu hướng nhiều ngày để vẽ biểu đồ */
router.get('/trend', async (req: Request, res: Response) => {
  try {
    const days = parseInt(req.query.days as string) || 30;
    const snaps = await getRecentSnapshots(days);
    const trend = snaps.map((s) => ({
      date:        s.date,
      actualGMV:   s.revenue?.actualGMV ?? 0,
      targetGMV:   s.revenue?.targetGMV ?? 0,
      totalSkus:   s.inventory?.totalSkus ?? 0,
      lowStock:    s.inventory?.lowStockCount ?? 0,
    }));
    res.json({ success: true, data: trend });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/dates — danh sách ngày có snapshot */
router.get('/dates', async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await listSnapshotDates() });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/snapshot/:date */
router.get('/snapshot/:date', async (req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await getSnapshot(req.params.date) });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** POST /api/data/analyze — Claude phân tích chiến lược → lưu snapshot.ai */
router.post('/analyze', async (_req: Request, res: Response) => {
  try {
    const ai = await runAiAnalysis();
    res.json({ success: true, data: ai });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** GET /api/data/qerp-status — trạng thái kết nối Q-ERP + lần quét gần nhất */
router.get('/qerp-status', async (_req: Request, res: Response) => {
  try {
    const snap  = await getLatestInventorySnapshot();
    const login = getLoginState();
    res.json({
      success: true,
      data: {
        hasAuth:      await hasQerpAuth(),
        loginState:   login.state,
        loginMessage: login.message,
        lastScrapeAt: snap?.inventory ? snap.scrapedAt : null,
        totalSkus:    snap?.inventory?.totalSkus ?? 0,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** POST /api/data/qerp-login — mở cửa sổ đăng nhập Q-ERP trên máy chủ (chạy nền) */
router.post('/qerp-login', (_req: Request, res: Response) => {
  try {
    const r = startQerpLogin();
    res.json({ success: true, data: r });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** POST /api/data/scrape — quét tồn kho Q-ERP (cần đã qerp:login) */
router.post('/scrape', async (_req: Request, res: Response) => {
  try {
    const inv = await scrapeInventory();
    await collectInventory(inv);
    res.json({ success: true, data: inv });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** POST /api/data/sheet-webhook — Google Apps Script gọi khi Sheet thay đổi → đồng bộ tức thì */
router.post('/sheet-webhook', async (req: Request, res: Response) => {
  const secret = process.env.SHEET_WEBHOOK_SECRET;
  const token  = (req.query.token as string) || (req.body && (req.body as { token?: string }).token);
  if (secret && token !== secret) {
    return res.status(401).json({ success: false, error: 'Token không hợp lệ' });
  }
  try {
    const snap = await collectRevenue();
    return res.json({ success: true, message: 'Đã đồng bộ doanh thu từ Google Sheet', updatedAt: snap.scrapedAt });
  } catch (error) {
    return res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/** POST /api/data/collect — thu thập ngay (đọc Sheet + scrape) → lưu snapshot */
router.post('/collect', async (_req: Request, res: Response) => {
  try {
    const { snapshot, errors } = await collectAll();
    res.json({ success: errors.length === 0, data: snapshot, errors });
  } catch (error) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
