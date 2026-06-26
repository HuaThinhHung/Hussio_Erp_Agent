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
import { getLatestInventorySnapshot, getLatestBusinessSnapshot, InventoryItem } from '../services/storageService';
import { buildPurchaseAdvisory } from '../services/advisorService';
import { detectAnomalies } from '../services/anomalyService';
import { getDailyKpiSeries } from '../services/historyService';
import { simulatePurchase } from '../services/scenarioService';
import { buildOutcomeReview } from '../services/outcomeService';
import { buildWebDashboard, buildShopeeDashboard, buildTikTokDashboard, buildFacebookDashboard } from '../services/channelDashboardService';
import { analyzeSizeCurve } from '../services/sizeCurveService';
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
    name: 'get_size_curve',
    description:
      'Phân tích SIZE CURVE — phát hiện mã+màu ĐANG BÁN nhưng bị "gãy size" (hết/thiếu size như S/M/L/XL trong khi size khác còn nhiều) → MẤT DOANH SỐ. ' +
      'Trả về số nhóm gãy size, tổng cầu 30 ngày đang bị bỏ lỡ, và danh sách mã+màu cần bổ size gấp (kèm size nào thiếu/cạn). ' +
      'Dùng khi sếp hỏi "mã nào gãy size?", "size nào hay hết?", "có thiếu size không?", "nên bổ/nhập size nào?".',
    input_schema: {
      type: 'object',
      properties: {
        productCode: { type: 'string', description: 'Lọc theo 1 mã gốc (vd "442"). Bỏ trống = quét toàn kho.' },
      },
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
  {
    name: 'get_business_overview',
    description:
      'Tổng quan kinh doanh REALTIME quét trực tiếp từ Q-ERP (console): doanh số hôm nay/hôm qua, lãi gộp & tỷ suất, ' +
      'so cùng kỳ, chi phí quảng cáo & ROAS, tổng giá trị tồn, tồn đọng (mua/CSKH/thanh toán) và xếp hạng các shop. ' +
      'Dùng khi sếp hỏi "hôm nay bán được bao nhiêu?", "lãi gộp thế nào?", "ads tốn bao nhiêu, ROAS ra sao?", "shop nào đang dẫn đầu?".',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'detect_anomalies',
    description:
      'Phát hiện BẤT THƯỜNG so lịch sử snapshot (z-score, tính bằng công thức — không bịa): vốn đọng tăng đột biến, ' +
      'số SKU sắp hết tăng, doanh thu/ngày tụt bất thường, SKU bán tăng vọt sắp cháy hàng, mã mới rơi vào vốn đọng. ' +
      'Dùng khi sếp hỏi "có gì bất thường/đáng lo?", "vì sao vốn đọng tăng?", hoặc để chẩn đoán gốc rễ.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_history_trend',
    description:
      'Xu hướng KPI kho + doanh thu theo NGÀY từ lịch sử snapshot: giá trị tồn, vốn đọng, số SKU sắp hết, số mã bán chậm, ' +
      'doanh thu trong ngày. Dùng khi sếp hỏi xu hướng nhiều ngày, "đang tăng hay giảm", so sánh theo thời gian.',
    input_schema: { type: 'object', properties: { days: { type: 'number', description: 'Số ngày gần nhất (mặc định 14).' } } },
  },
  {
    name: 'simulate_purchase',
    description:
      'Mô phỏng WHAT-IF nhập hàng (tính bằng công thức): "nếu nhập X cái mã Y thì sao?". Trả về: có kịp trước khi CHÁY HÀNG ' +
      'không (theo lead-time), cần bao nhiêu VỐN, sau khi nhập trữ đủ bán mấy ngày. Dùng khi sếp hỏi "nếu nhập 500 mã 428-19", ' +
      '"nhập thêm bao nhiêu thì đủ", "nhập có kịp mùa không".',
    input_schema: {
      type: 'object',
      properties: {
        query:    { type: 'string', description: 'Mã SKU hoặc tên sản phẩm.' },
        qty:      { type: 'number', description: 'Số lượng dự định nhập.' },
        leadDays: { type: 'number', description: 'Số ngày hàng về (tuỳ chọn, mặc định 20).' },
      },
      required: ['query', 'qty'],
    },
  },
  {
    name: 'get_outcome_review',
    description:
      'Đối chiếu KHUYẾN NGHỊ/BẤT THƯỜNG mà Bộ não AI báo TRƯỚC ĐÂY với thực tế hiện tại (vốn đọng đã giảm chưa, mã cảnh báo sắp cháy đã nhập/đã hết chưa). ' +
      'Dùng khi sếp hỏi "lần trước khuyên có hiệu quả không", "vốn đọng tuần trước giờ sao", "đã cải thiện chưa".',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'get_channel_dashboard',
    description:
      'Số liệu 1 KÊNH BÁN từ Google Sheet kênh: web | shopee | tiktok | facebook — mục tiêu vs thực đạt, %, và CHỈ SỐ RIÊNG KÊNH. ' +
      'WEB (thông số website): doanh thu vs mục tiêu, LƯỢT TRUY CẬP (traffic), TỈ LỆ CHUYỂN ĐỔI (CR%), chi phí ads, số liệu THEO NGÀY ' +
      '(ngày tốt/kém nhất, 7 ngày gần nhất), so sánh NHIỀU THÁNG, mục tiêu năm. Shopee/TikTok/FB: đơn/AOV/CR/lãi gộp/top SP. ' +
      'Dùng khi sếp hỏi riêng 1 kênh hoặc HỎI VỀ THÔNG SỐ WEBSITE ("traffic web bao nhiêu", "CR web tháng này", "web đạt mấy %", "ngày nào web bán tốt nhất").',
    input_schema: {
      type: 'object',
      properties: { channel: { type: 'string', enum: ['web', 'shopee', 'tiktok', 'facebook'], description: 'Tên kênh.' } },
      required: ['channel'],
    },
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

async function toolSizeCurve(productCode?: string): Promise<string> {
  const res = await analyzeSizeCurve({ productCode: productCode || undefined, limit: 15 });
  if (!res.snapshotDate) return 'Chưa có dữ liệu tồn kho. Cần quét Q-ERP trước.';
  const broken = res.groups.filter((g) => g.brokenSizes.length > 0);
  return JSON.stringify({
    snapshotDate: res.snapshotDate,
    summary: res.summary,
    brokenGroups: broken.slice(0, 12).map((g) => ({
      code: g.lineCode, name: g.name, color: g.color, category: g.category,
      severity: g.severity, sold30: g.soldTotal, available: g.availTotal,
      sizes: g.sizes.map((s) => `${s.size}:av${s.available}/sold${s.sold30}`),
      brokenSizes: g.brokenSizes.map((b) => `${b.size}(${b.reason})`),
    })),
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
        estimated: c.estimated || undefined,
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

async function toolBusinessOverview(): Promise<string> {
  const snap = await getLatestBusinessSnapshot();
  if (!snap?.business) {
    return 'Chưa có dữ liệu tổng quan kinh doanh. Cần quét Q-ERP console (nút "Quét tổng quan" hoặc đợi nhịp quét).';
  }
  const b = snap.business;
  // Bỏ raw (nặng token) — chỉ trả số đã chuẩn hoá + danh sách shop rút gọn
  return JSON.stringify({
    scrapedAt:        snap.scrapedAt,
    revenueToday:     b.revenueToday != null ? r(b.revenueToday) : null,
    revenueYesterday: b.revenueYesterday != null ? r(b.revenueYesterday) : null,
    grossProfit:      b.grossProfit != null ? r(b.grossProfit) : null,
    grossMarginPct:   b.grossMarginPct ?? null,
    revenueChainPct:  b.revenueChainPct ?? null,
    adsCost:          b.adsCost != null ? r(b.adsCost) : null,
    acosPct:          b.acosPct ?? null,
    roas:             b.roas ?? null,
    inventoryValue:   b.inventoryValue != null ? r(b.inventoryValue) : null,
    backlog:          b.backlog ?? null,
    orderExceptions:  b.orderExceptions ?? null,
    shopRanking:      (b.shopRanking ?? []).slice(0, 12).map((s) => ({
      shop: s.shopName, sales: r(s.sales),
      adsCost: s.adsCost != null ? r(s.adsCost) : undefined,
      grossProfit: s.grossProfit != null ? r(s.grossProfit) : undefined,
      platform: s.platform, manager: s.manager,
    })),
    capturedEndpoints: b.capturedEndpoints,
    note:             b.note ?? undefined,
  });
}

async function toolDetectAnomalies(): Promise<string> {
  const anomalies = await detectAnomalies();
  if (!anomalies.length) {
    return JSON.stringify({ count: 0, message: 'Không có bất thường nổi bật so với lịch sử gần đây.' });
  }
  return JSON.stringify({
    count: anomalies.length,
    anomalies: anomalies.slice(0, 15).map((a) => ({
      severity: a.severity, scope: a.scope, metric: a.metric,
      title: a.title, detail: a.detail, productCode: a.productCode,
    })),
  });
}

async function toolHistoryTrend(days: number): Promise<string> {
  const series = await getDailyKpiSeries(days && days > 0 ? days : 14);
  if (!series.length) return 'Chưa có lịch sử snapshot để vẽ xu hướng.';
  return JSON.stringify({
    days: series.length,
    series: series.map((s) => ({
      date: s.date, stockValue: r(s.stockValue), deadStockValue: r(s.deadStockValue),
      lowStockCount: s.lowStockCount, slowCount: s.slowCount,
      revenueDay: s.revenueDay != null ? r(s.revenueDay) : null,
    })),
  });
}

async function toolSimulatePurchase(query: string, qty: number, leadDays?: number): Promise<string> {
  const res = await simulatePurchase(query, qty, leadDays);
  return JSON.stringify(res);
}

async function toolChannelDashboard(channel: string): Promise<string> {
  switch ((channel || '').toLowerCase()) {
    case 'web': {
      const d = await buildWebDashboard();
      const c = d.currentMonth;
      if (!c) return JSON.stringify({ channel: 'web', note: 'Chưa có dữ liệu kênh Web tháng này.' });
      const withData = (c.daily || []).filter((x) => x.actualRev > 0);
      const totalAds = (c.daily || []).reduce((s, x) => s + (x.adsCost || 0), 0);
      const byRev = [...withData].sort((a, b) => b.actualRev - a.actualRev);
      const best = byRev[0] ?? null;
      const worst = byRev[byRev.length - 1] ?? null;
      const last7 = withData.slice(-7).map((x) => ({ date: x.date, rev: r(x.actualRev), traffic: x.traffic, crPct: x.crPct }));
      return JSON.stringify({
        channel: 'web', month: c.monthLabel,
        targetRev: r(c.targetRev), actualRev: r(c.actualRev), pctTarget: c.pctTarget, status: c.status,
        trafficAvg: r(c.trafficAvg), crPctAvg: c.crPctAvg, adsCostTotal: r(totalAds),
        daysWithData: withData.length,
        bestDay: best ? { date: best.date, rev: r(best.actualRev), traffic: best.traffic, crPct: best.crPct } : null,
        worstDay: worst ? { date: worst.date, rev: r(worst.actualRev) } : null,
        last7Days: last7,
        recentMonths: (d.allMonths || []).slice(-4).map((m) => ({
          month: m.monthLabel, target: r(m.targetRev), actual: r(m.actualRev), pctTarget: m.pctTarget, trafficAvg: r(m.trafficAvg), crPctAvg: m.crPctAvg,
        })),
        yearlyTarget: d.yearlyTarget ? { year: d.yearlyTarget.year, total: r(d.yearlyTarget.total) } : null,
        warnings: (d.warnings || []).slice(0, 3),
      });
    }
    case 'shopee': {
      const c = (await buildShopeeDashboard()).current;
      return JSON.stringify(c
        ? { channel: 'shopee', month: c.monthLabel, target: r(c.targetGMV), actual: r(c.actualGMV), pctTarget: c.pctTarget, status: c.status, orders: c.totalOrders, aov: r(c.avgAOV), crPct: c.avgCRPct }
        : { channel: 'shopee', note: 'Chưa có dữ liệu Shopee tháng này.' });
    }
    case 'tiktok': {
      const c = (await buildTikTokDashboard()).current;
      return JSON.stringify(c
        ? { channel: 'tiktok', month: c.monthLabel, target: r(c.targetTotal ?? 0), actualGMV: r(c.actualGMV ?? 0), actualNMV: r(c.actualNMV ?? 0), profit: r(c.profit ?? 0), pctTarget: c.pctTarget ?? 0, status: c.status ?? null }
        : { channel: 'tiktok', note: 'Chưa có dữ liệu TikTok tháng này.' });
    }
    case 'facebook': {
      const c = (await buildFacebookDashboard()).current;
      return JSON.stringify(c
        ? { channel: 'facebook', month: c.monthLabel, totalRevenue: r(c.totalRevenue), daysWithData: c.daysWithData, avgPerDay: r(c.avgPerDay), topProducts: (c.topProducts ?? []).slice(0, 5).map((p) => ({ sku: p.sku, name: p.name, revenue: r(p.revenue) })) }
        : { channel: 'facebook', note: 'Chưa có dữ liệu Facebook tháng này.' });
    }
    default:
      return 'Kênh không hợp lệ. Chọn: web | shopee | tiktok | facebook.';
  }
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
      case 'get_size_curve':
        return await toolSizeCurve(input.productCode != null ? String(input.productCode) : undefined);
      case 'get_revenue_pl':
        return await toolRevenuePL();
      case 'get_business_overview':
        return await toolBusinessOverview();
      case 'detect_anomalies':
        return await toolDetectAnomalies();
      case 'get_history_trend':
        return await toolHistoryTrend(Number(input.days ?? 14));
      case 'simulate_purchase':
        return await toolSimulatePurchase(String(input.query ?? ''), Number(input.qty ?? 0), input.leadDays != null ? Number(input.leadDays) : undefined);
      case 'get_outcome_review':
        return JSON.stringify(await buildOutcomeReview());
      case 'get_channel_dashboard':
        return await toolChannelDashboard(String(input.channel ?? ''));
      default:
        return `Tool không tồn tại: ${toolName}`;
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error(`[dataTools] Lỗi thực thi ${toolName}:`, error);
    return `Lỗi khi lấy dữ liệu (${toolName}): ${msg}`;
  }
}
