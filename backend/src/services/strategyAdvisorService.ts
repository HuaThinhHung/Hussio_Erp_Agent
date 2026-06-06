/**
 * ============================================================
 * Strategy Advisor Service — AI phân tích chiến lược toàn diện
 * ============================================================
 * Đọc toàn bộ dữ liệu thật (kho + doanh thu + P&L + xu hướng + advisory)
 * → Claude sinh báo cáo chiến lược có cấu trúc JSON gồm 6 phần:
 *   overview · purchasing · liquidation · channels · risks · weeklyActions
 * ============================================================
 */

import { fetchRevenue, computeProfitLoss, fetchMonthlyTrend } from '../lib/sheetClient';
import { buildPurchaseAdvisory } from './advisorService';
import { getLatestInventorySnapshot } from './storageService';
import { STRATEGY_BRAIN } from './strategyBrain';
import { generateJson } from './llmProvider';
import { logger } from '../lib/logger';

const REVENUE_GID   = process.env.GOOGLE_SHEET_REVENUE_GID || '422540415';
const REVENUE_MONTH = process.env.GOOGLE_SHEET_REVENUE_MONTH || '';

// ─── Types ────────────────────────────────────────────────

export interface PurchaseItem {
  productCode:  string;
  productName:  string;
  color?:       string;
  size?:        string;
  daysLeft:     number;
  currentQty:   number;
  suggestedQty: number;
  reason:       string;
}

export interface LiquidationItem {
  productCode: string;
  productName: string;
  color?:      string;
  currentQty:  number;
  stockValue:  number;
  ageDays:     number;
  method:      string;
  reason:      string;
}

export interface ChannelStrategy {
  status:  'good' | 'average' | 'weak';
  revenue: number;
  pct:     number;
  margin?: number;
  actions: string[];
}

export interface StrategyRisk {
  severity:   'high' | 'medium' | 'low';
  title:      string;
  description: string;
  mitigation: string;
}

export interface WeeklyAction {
  priority: number;
  action:   string;
  why:      string;
  impact:   string;
}

export interface StrategyReport {
  generatedAt:  string;
  period:       string;
  urgency:      'critical' | 'attention' | 'stable';
  overview:     string;
  highlights:   string[];
  purchasing: {
    summary:   string;
    urgent:    PurchaseItem[];
    recommend: PurchaseItem[];
  };
  liquidation: {
    summary: string;
    items:   LiquidationItem[];
  };
  channels: {
    facebook: ChannelStrategy;
    shopee:   ChannelStrategy;
    tiktok:   ChannelStrategy;
    web:      ChannelStrategy;
  };
  risks:         StrategyRisk[];
  weeklyActions: WeeklyAction[];
}

// ─── Main ─────────────────────────────────────────────────

export async function buildStrategyReport(): Promise<StrategyReport> {
  // Thu thập dữ liệu song song
  const [revRes, plRes, trendRes, invSnap, advRes] = await Promise.allSettled([
    fetchRevenue({ gid: REVENUE_GID, month: REVENUE_MONTH }),
    computeProfitLoss({ monthNum: new Date().getMonth() + 1 }),
    fetchMonthlyTrend(),
    getLatestInventorySnapshot(),
    buildPurchaseAdvisory(),
  ]);

  const rev  = revRes.status  === 'fulfilled' ? revRes.value  : null;
  const pl   = plRes.status   === 'fulfilled' ? plRes.value   : null;
  const trend = trendRes.status === 'fulfilled' ? trendRes.value : [];
  const inv  = invSnap.status === 'fulfilled' ? invSnap.value?.inventory ?? null : null;
  const adv  = advRes.status  === 'fulfilled' ? advRes.value  : null;

  // ── Build context cho Claude ──────────────────────────

  const vnd = (n: number) => n >= 1e9
    ? `${(n / 1e9).toFixed(2)} tỷ đ`
    : n >= 1e6
      ? `${Math.round(n / 1e6)} tr đ`
      : `${n.toLocaleString('vi-VN')} đ`;

  const revCtx = rev ? `
DOANH THU THÁNG ${rev.month}:
- Thực tế: ${vnd(rev.actualGMV)} / Target: ${vnd(rev.targetGMV)} (${rev.pctTarget}% đạt)
- Kênh: Facebook ${vnd(rev.byChannel.facebook)} · Shopee ${vnd(rev.byChannel.shopee)} · TikTok ${vnd(rev.byChannel.tiktok)} · Web ${vnd(rev.byChannel.web)}` : '- Chưa có dữ liệu doanh thu.';

  const plCtx = pl?.channels?.length ? `
LỜI / LỖ THEO KÊNH (tháng ${pl.month}):
${pl.channels.map((c) => `- ${c.channel}: DT ${vnd(c.revenue)} | Lợi nhuận ${vnd(c.profit)} (biên ${c.marginPct}%)`).join('\n')}
- Tổng: DT ${vnd(pl.totals.revenue)} | LN ${vnd(pl.totals.profit)} (biên ${pl.totals.marginPct}%)` : '- Chưa có dữ liệu P&L.';

  const trendTop = (trend ?? []).filter((t) => t.actual2026 > 0).slice(-3);
  const trendCtx = trendTop.length ? `
XU HƯỚNG 3 THÁNG GẦN NHẤT (2026):
${trendTop.map((t) => `- T${t.month}: ${vnd(t.actual2026)} (${t.pctTarget}% target · YoY ${t.growthYoY !== null ? (t.growthYoY >= 0 ? '+' : '') + t.growthYoY + '%' : 'N/A'})`).join('\n')}` : '';

  const invCtx = inv ? `
TÌNH TRẠNG KHO (${inv.warehouseCode}):
- Tổng: ${inv.totalSkus} SKU · ${inv.totalAvailable.toLocaleString()} cái khả dụng · Vốn đọng: ${vnd(inv.totalStockValue)}
- Phân loại: ${inv.hotCount} bán chạy · ${inv.lowStockCount} sắp hết · ${inv.slowCount} bán chậm · ${inv.newCount} hàng mới
- Vốn chôn ở hàng chậm: ${vnd(inv.deadStockValue)} (${inv.totalStockValue > 0 ? Math.round(inv.deadStockValue / inv.totalStockValue * 100) : 0}% tổng kho)` : '- Chưa có dữ liệu kho.';

  const urgentBuy = adv?.buyList?.filter((i) => i.action === 'BUY_URGENT').slice(0, 10) ?? [];
  const recBuy    = adv?.buyList?.filter((i) => i.action === 'BUY').slice(0, 10) ?? [];
  const liquidate = adv?.liquidateList?.slice(0, 10) ?? [];

  const advCtx = adv ? `
GỢI Ý NHẬP HÀNG (công thức tồn kho):
- NHẬP GẤP (${urgentBuy.length} mã): ${urgentBuy.slice(0, 5).map((i) => `${i.productCode}/${i.color ?? ''}/${i.size ?? ''} còn ${i.daysLeft} ngày (gợi ý nhập ${i.suggestedQty} cái)`).join('; ')}
- NÊN NHẬP (${recBuy.length} mã): ${recBuy.slice(0, 5).map((i) => `${i.productCode}/${i.color ?? ''}/${i.size ?? ''} (${i.daysLeft} ngày còn lại)`).join('; ')}
- XẢ HÀNG (${liquidate.length} mã vốn đọng): ${liquidate.slice(0, 5).map((i) => `${i.productCode} tồn ${i.ageDays} ngày, vốn ${vnd(i.stockValue)}`).join('; ')}
- KPI: Vốn đọng ${vnd(adv.kpi.deadStockValue)} · Vòng quay kho ${adv.kpi.turnover} lần/năm` : '- Chưa có dữ liệu advisory.';

  const context = [revCtx, plCtx, trendCtx, invCtx, advCtx].filter(Boolean).join('\n');

  // ── Prompt ────────────────────────────────────────────

  const systemPrompt = `${STRATEGY_BRAIN}

=== NHIỆM VỤ ĐẶC BIỆT: SINH BÁO CÁO CHIẾN LƯỢC JSON ===
Bạn sẽ phân tích dữ liệu kinh doanh HUSSIO và trả về MỘT ĐỐI TƯỢNG JSON duy nhất (không có text ngoài JSON).
Cấu trúc JSON bắt buộc như dưới. Mọi string phải bằng tiếng Việt, ngắn gọn, súc tích.
Chỉ bình luận những gì CÓ SỐ LIỆU THẬT; không bịa số nếu dữ liệu thiếu.`;

  const userPrompt = `Dữ liệu thực tế hiện tại của HUSSIO:
${context}

Hãy phân tích và trả về JSON theo ĐÚNG cấu trúc sau (không có text nào ngoài JSON):

{
  "urgency": "critical|attention|stable",
  "overview": "2-3 đoạn tóm tắt tình hình tổng thể (tình hình doanh thu, kho, cơ hội & rủi ro nổi bật nhất)",
  "highlights": ["điểm nổi bật 1", "điểm nổi bật 2", "điểm nổi bật 3", "điểm nổi bật 4", "điểm nổi bật 5"],
  "purchasing": {
    "summary": "1-2 câu tóm tắt tình trạng nhập hàng",
    "urgent": [
      { "productCode": "...", "productName": "...", "color": "...", "size": "...", "daysLeft": 0, "currentQty": 0, "suggestedQty": 0, "reason": "lý do ngắn" }
    ],
    "recommend": [
      { "productCode": "...", "productName": "...", "color": "...", "size": "...", "daysLeft": 0, "currentQty": 0, "suggestedQty": 0, "reason": "lý do ngắn" }
    ]
  },
  "liquidation": {
    "summary": "1-2 câu tóm tắt tình trạng xả hàng",
    "items": [
      { "productCode": "...", "productName": "...", "color": "...", "currentQty": 0, "stockValue": 0, "ageDays": 0, "method": "Giảm giá X% / Flash sale / Bundle / ...", "reason": "lý do" }
    ]
  },
  "channels": {
    "facebook":  { "status": "good|average|weak", "revenue": 0, "pct": 0, "margin": 0, "actions": ["hành động 1", "hành động 2"] },
    "shopee":    { "status": "good|average|weak", "revenue": 0, "pct": 0, "margin": 0, "actions": ["hành động 1", "hành động 2"] },
    "tiktok":    { "status": "good|average|weak", "revenue": 0, "pct": 0, "margin": 0, "actions": ["hành động 1", "hành động 2"] },
    "web":       { "status": "good|average|weak", "revenue": 0, "pct": 0, "margin": 0, "actions": ["hành động 1", "hành động 2"] }
  },
  "risks": [
    { "severity": "high|medium|low", "title": "...", "description": "...", "mitigation": "..." }
  ],
  "weeklyActions": [
    { "priority": 1, "action": "Việc cần làm cụ thể", "why": "lý do ngắn", "impact": "tác động kỳ vọng" }
  ]
}`;

  logger.info('[Strategy] Đang sinh báo cáo chiến lược AI...');

  const raw = await generateJson({
    system:    systemPrompt,
    user:      userPrompt,
    maxTokens: 8192, // báo cáo chiến lược dài (6 phần) — tránh cắt cụt
  });

  // Parse JSON (dọn dẹp code block nếu Claude bọc trong ```)
  let parsed: Omit<StrategyReport, 'generatedAt' | 'period'>;
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch (e) {
    logger.error('[Strategy] Lỗi parse JSON:', e);
    throw new Error('AI không trả về JSON hợp lệ. Thử lại sau.');
  }

  const report: StrategyReport = {
    generatedAt: new Date().toISOString(),
    period:      rev?.month ?? new Date().toLocaleDateString('vi-VN', { month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }),
    ...parsed,
  };

  logger.info(`[Strategy] ✅ Báo cáo chiến lược sinh xong (urgency: ${report.urgency})`);
  return report;
}
