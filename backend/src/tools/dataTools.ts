/**
 * ============================================================
 * dataTools.ts — Công cụ (Tool Use) cho Claude đọc DỮ LIỆU THẬT
 * ============================================================
 * Thay cho erpTools cũ (gọi API Glink trả phí → đã bỏ).
 * Nguồn dữ liệu:
 *   • Tồn kho  → snapshot Q-ERP scrape mỗi sáng (storageService)
 *   • Nhập/xả  → advisorService (tính bằng công thức, không cần AI)
 *   • Doanh thu/P&L → Google Sheet read-only (sheetClient)
 *
 * Nguyên tắc: TRẢ VỀ GỌN (top-list + KPI) để prompt Claude rẻ token.
 * ============================================================
 */
import Anthropic from '@anthropic-ai/sdk';
import { getLatestInventorySnapshot, InventoryItem } from '../services/storageService';
import { buildPurchaseAdvisory } from '../services/advisorService';
import { fetchRevenue, computeProfitLoss, fetchMonthlyTrend } from '../lib/sheetClient';
import { logger } from '../lib/logger';

const r = (n: number | undefined | null) => Math.round(n ?? 0);

/** Tháng hiện tại theo giờ VN (1–12) */
function currentMonthVN(): number {
  return parseInt(
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1],
    10
  );
}

/** Item tồn kho gọn cho Claude (ít token) */
function compactItem(i: InventoryItem) {
  return {
    code: i.productCode,
    name: i.productName,
    color: i.color || undefined,
    size: i.size || undefined,
    available: i.availableQty,
    onway: i.onwayQty || 0,
    sold30: r(i.sold30),
    daysLeft: i.daysLeft != null && i.daysLeft < 999 ? r(i.daysLeft) : null,
    ageDays: r(i.ageDays),
    costPrice: r(i.costPrice),
    stockValue: r(i.stockValue),
    tag: i.tag,
  };
}

// ════════════════════════════════════════════════════════
// ĐỊNH NGHĨA TOOL (cho Claude)
// ════════════════════════════════════════════════════════

export const DATA_TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_inventory_overview',
    description:
      'Tổng quan tồn kho HUSSIO từ lần quét Q-ERP gần nhất: tổng SKU, tổng giá trị tồn, vốn đọng, ' +
      'và các danh sách rút gọn (bán chạy, cần nhập gấp, vốn đọng/bán chậm, hàng mới về). ' +
      'Dùng khi sếp hỏi sức khoẻ kho, hàng nào bán chạy, hàng nào sắp hết, hàng nào tồn đọng.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_sku_stock',
    description:
      'Tra cứu tồn kho theo mã sản phẩm hoặc tên (khớp một phần, không phân biệt hoa thường). ' +
      'Trả về các biến thể khớp kèm tồn khả dụng / đang về, tốc độ bán 30 ngày, số ngày bán còn lại, ' +
      'tuổi tồn kho, giá vốn và giá trị tồn. Dùng khi sếp hỏi "tồn mã 428-19 còn bao nhiêu?".',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Mã SKU hoặc một phần tên sản phẩm cần tra cứu (vd: "428-1", "sơ mi").' },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_purchase_advisory',
    description:
      'Khuyến nghị nhập / xả hàng tính bằng công thức (tốc độ bán + safety stock + lead time), KHÔNG cần dữ liệu trả phí. ' +
      'Trả về KPI (số mã nên mua, giá trị cần nhập, số mã nên xả, vốn đọng, vòng quay kho) cùng danh sách BUY và LIQUIDATE rút gọn. ' +
      'Dùng khi sếp hỏi "nên nhập thêm hàng gì, bao nhiêu?" hoặc "mã nào nên xả?".',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_revenue_pl',
    description:
      'Doanh thu tháng hiện tại từ Google Sheet (mục tiêu vs thực đạt, theo từng kênh Facebook/Shopee/TikTok/Web), ' +
      'lời/lỗ tạm tính từng kênh (doanh thu − giá vốn − chi phí bán), và xu hướng nhiều tháng (so cùng kỳ 2025). ' +
      'Dùng khi sếp hỏi tình hình doanh thu, kênh nào hiệu quả, biên lợi nhuận, tháng nào tăng/giảm.',
    input_schema: { type: 'object', properties: {} },
  },
];

// ════════════════════════════════════════════════════════
// THỰC THI TOOL
// ════════════════════════════════════════════════════════

async function toolInventoryOverview(): Promise<string> {
  const snap = await getLatestInventorySnapshot();
  if (!snap?.inventory || snap.inventory.totalSkus === 0) {
    return 'Chưa có dữ liệu tồn kho. Cần quét Q-ERP trước (nút "Quét tồn kho" hoặc đăng nhập lại Q-ERP).';
  }
  const inv = snap.inventory;
  const items = inv.items ?? [];

  const bySoldDesc  = (a: InventoryItem, b: InventoryItem) => (b.sold30 ?? 0) - (a.sold30 ?? 0);
  const byValueDesc = (a: InventoryItem, b: InventoryItem) => (b.stockValue ?? 0) - (a.stockValue ?? 0);
  const byUrgency   = (a: InventoryItem, b: InventoryItem) =>
    (a.daysLeft ?? 0) - (b.daysLeft ?? 0) || (b.sold30 ?? 0) - (a.sold30 ?? 0);
  const byNewest    = (a: InventoryItem, b: InventoryItem) => (a.ageDays ?? 9999) - (b.ageDays ?? 9999);

  const out = {
    scrapedAt:       snap.scrapedAt,
    warehouseCode:   inv.warehouseCode,
    totalSkus:       inv.totalSkus,
    totalQty:        inv.totalQty,
    totalAvailable:  inv.totalAvailable,
    totalOnway:      inv.totalOnway,
    totalStockValue: r(inv.totalStockValue),
    deadStockValue:  r(inv.deadStockValue),
    deadStockPct:    inv.totalStockValue > 0 ? Math.round((inv.deadStockValue / inv.totalStockValue) * 1000) / 10 : 0,
    counts: { hot: inv.hotCount, new: inv.newCount, slow: inv.slowCount, low: inv.lowStockCount },
    bestSellers:  items.filter((i) => i.tag === 'hot').sort(bySoldDesc).slice(0, 8).map(compactItem),
    needRestock:  items.filter((i) => i.tag === 'low').sort(byUrgency).slice(0, 12).map(compactItem),
    deadStock:    items.filter((i) => i.tag === 'slow').sort(byValueDesc).slice(0, 8).map(compactItem),
    newArrivals:  items.filter((i) => i.tag === 'new').sort(byNewest).slice(0, 6).map(compactItem),
  };
  return JSON.stringify(out);
}

async function toolSkuStock(query: string): Promise<string> {
  const q = (query || '').trim().toLowerCase();
  if (!q) return 'Cần cung cấp mã SKU hoặc tên sản phẩm để tra cứu.';

  const snap = await getLatestInventorySnapshot();
  if (!snap?.inventory || snap.inventory.totalSkus === 0) {
    return 'Chưa có dữ liệu tồn kho. Cần quét Q-ERP trước.';
  }
  const items = snap.inventory.items ?? [];
  const matched = items.filter(
    (i) => i.productCode.toLowerCase().includes(q) || (i.productName || '').toLowerCase().includes(q)
  );
  if (matched.length === 0) {
    return JSON.stringify({ query, found: 0, message: `Không tìm thấy SKU nào khớp "${query}" trong snapshot tồn kho gần nhất.` });
  }
  const detailed = matched.slice(0, 20).map((i) => ({
    ...compactItem(i),
    total: i.totalQty,
    frozen: i.frozenQty || 0,
    avgDailySales: Math.round((i.avgDailySales ?? 0) * 10) / 10,
    performance: i.performance || undefined,
  }));
  // Tổng gộp các biến thể (hữu ích khi hỏi "tổng tồn mã 428-1")
  const sumAvailable = matched.reduce((s, i) => s + (i.availableQty || 0), 0);
  const sumTotal     = matched.reduce((s, i) => s + (i.totalQty || 0), 0);
  const sumOnway     = matched.reduce((s, i) => s + (i.onwayQty || 0), 0);
  return JSON.stringify({
    query,
    found: matched.length,
    scrapedAt: snap.scrapedAt,
    sum: { available: sumAvailable, total: sumTotal, onway: sumOnway },
    items: detailed,
  });
}

async function toolPurchaseAdvisory(): Promise<string> {
  const adv = await buildPurchaseAdvisory();
  if (!adv) return 'Chưa có dữ liệu tồn kho để tính khuyến nghị nhập hàng. Cần quét Q-ERP trước.';

  const slim = (x: {
    productCode: string; productName: string; color?: string; size?: string;
    availableQty: number; onwayQty: number; sold30: number; daysLeft: number;
    ageDays: number; stockValue: number; action: string; suggestedQty: number;
    buyValue: number; reason: string;
  }) => ({
    code: x.productCode, name: x.productName,
    color: x.color || undefined, size: x.size || undefined,
    available: x.availableQty, onway: x.onwayQty, sold30: r(x.sold30),
    daysLeft: x.daysLeft < 999 ? r(x.daysLeft) : null, ageDays: r(x.ageDays),
    stockValue: r(x.stockValue), action: x.action,
    suggestedQty: x.suggestedQty, buyValue: r(x.buyValue), reason: x.reason,
  });

  return JSON.stringify({
    generatedAt: adv.generatedAt,
    params: adv.params,
    kpi: {
      buyCount: adv.kpi.buyCount, buyValue: r(adv.kpi.buyValue),
      liquidateCount: adv.kpi.liquidateCount, liquidateValue: r(adv.kpi.liquidateValue),
      watchCount: adv.kpi.watchCount, holdCount: adv.kpi.holdCount,
      totalStockValue: r(adv.kpi.totalStockValue), deadStockValue: r(adv.kpi.deadStockValue),
      monthlyCogs: r(adv.kpi.monthlyCogs), turnover: Math.round(adv.kpi.turnover * 100) / 100,
    },
    buyList: adv.buyList.slice(0, 20).map(slim),
    liquidateList: adv.liquidateList.slice(0, 15).map(slim),
  });
}

async function toolRevenuePL(): Promise<string> {
  const monthNum = currentMonthVN();
  const [revenue, pl, trend] = await Promise.allSettled([
    fetchRevenue(),
    computeProfitLoss({ monthNum }),
    fetchMonthlyTrend(),
  ]);

  const out: Record<string, unknown> = {};

  if (revenue.status === 'fulfilled') {
    const rv = revenue.value;
    out.revenue = {
      month: rv.month, targetGMV: r(rv.targetGMV), actualGMV: r(rv.actualGMV),
      pctTarget: rv.pctTarget, byChannel: rv.byChannel, note: rv.note,
    };
  } else {
    out.revenueError = 'Không đọc được doanh thu từ Google Sheet: ' + (revenue.reason as Error)?.message;
  }

  if (pl.status === 'fulfilled') {
    const p = pl.value;
    out.profitLoss = {
      month: p.month,
      channels: p.channels.map((c) => ({
        channel: c.channel, revenue: r(c.revenue), cogs: r(c.cogs),
        sellCost: r(c.sellCost), profit: r(c.profit), marginPct: c.marginPct,
      })),
      totals: {
        revenue: r(p.totals.revenue), cogs: r(p.totals.cogs), sellCost: r(p.totals.sellCost),
        profit: r(p.totals.profit), marginPct: p.totals.marginPct,
      },
      note: p.note,
    };
  } else {
    out.profitLossError = 'Không tính được P&L: ' + (pl.reason as Error)?.message;
  }

  if (trend.status === 'fulfilled') {
    out.monthlyTrend = trend.value.map((m) => ({
      month: m.month, target2026: r(m.target2026), actual2026: r(m.actual2026),
      actual2025: r(m.actual2025), growthYoY: m.growthYoY, pctTarget: m.pctTarget,
    }));
  }

  return JSON.stringify(out);
}

/** Bộ điều phối tool — gọi từ agentService */
export async function executeTool(toolName: string, input: Record<string, unknown>): Promise<string> {
  try {
    switch (toolName) {
      case 'get_inventory_overview':
        return await toolInventoryOverview();
      case 'get_sku_stock':
        return await toolSkuStock(String(input.query ?? ''));
      case 'get_purchase_advisory':
        return await toolPurchaseAdvisory();
      case 'get_revenue_pl':
        return await toolRevenuePL();
      default:
        return `Tool không tồn tại: ${toolName}`;
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error(`[dataTools] Lỗi thực thi ${toolName}:`, error);
    return `Lỗi khi lấy dữ liệu (${toolName}): ${msg}`;
  }
}
