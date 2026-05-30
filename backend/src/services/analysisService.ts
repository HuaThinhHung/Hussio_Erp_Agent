/**
 * ============================================================
 * AI Analysis Service — Claude phân tích chiến lược
 * ============================================================
 * Lấy doanh thu (Sheet) + lời/lỗ + tồn kho (snapshot) làm context,
 * cho Claude phân tích → khuyến nghị: nên nhập hàng nào, hàng/kênh
 * chậm cần né, kênh/chiến dịch hiệu quả. Lưu vào snapshot.ai.
 * ============================================================
 */
import Anthropic from '@anthropic-ai/sdk';
import { fetchRevenue, computeProfitLoss, fetchMonthlyTrend } from '../lib/sheetClient';
import { getLatestInventorySnapshot, patchTodaySnapshot, AiAnalysis } from './storageService';
import { buildPurchaseAdvisory } from './advisorService';
import { STRATEGY_BRAIN } from './strategyBrain';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const fmt   = (n: number) => (n || 0).toLocaleString('vi-VN') + 'đ';
const short = (n: number) => (!n ? '0đ' : n >= 1e9 ? (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ' : n >= 1e6 ? Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr' : Math.round(n).toLocaleString('vi-VN') + 'đ');

export async function runAiAnalysis(): Promise<AiAnalysis> {
  const monthNum = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);

  // Revenue/PL tự lấy tab tháng hiện tại; thêm gợi ý nhập, phân loại tồn kho & xu hướng YoY
  const [rev, pl, snap, advisory, trend] = await Promise.all([
    fetchRevenue(),
    computeProfitLoss({ monthNum }),
    getLatestInventorySnapshot(),
    buildPurchaseAdvisory(),
    fetchMonthlyTrend(),
  ]);

  const inv = snap?.inventory;
  const slowMonths = trend
    .filter((t) => t.growthYoY !== null && (t.growthYoY as number) < 0)
    .map((t) => `T${t.month} (${t.growthYoY}% so 2025)`);

  const context = [
    `DOANH THU THÁNG ${rev.month} — mục tiêu ${fmt(rev.targetGMV)}, đã đạt ${fmt(rev.actualGMV)} (${rev.pctTarget}%):`,
    `- Facebook ${fmt(rev.byChannel.facebook)} · Shopee ${fmt(rev.byChannel.shopee)} · TikTok ${fmt(rev.byChannel.tiktok)} · Website ${fmt(rev.byChannel.web)}`,
    ``,
    `LỜI/LỖ THEO KÊNH (tạm tính):`,
    ...pl.channels.map((c) => `- ${c.channel}: DT ${short(c.revenue)}, LN ${short(c.profit)} (biên ${c.marginPct}%)`),
    `- TỔNG: lợi nhuận ${short(pl.totals.profit)} (biên ${pl.totals.marginPct}%)`,
    ``,
    `XU HƯỚNG SO CÙNG KỲ 2025: ${slowMonths.length ? 'tháng tăng trưởng ÂM: ' + slowMonths.join(', ') : 'các tháng đều tăng so 2025'}`,
    ``,
    inv
      ? `TỒN KHO: ${inv.totalSkus} mã · giá trị ${short(inv.totalStockValue)} · vốn đọng ${short(inv.deadStockValue)} (${Math.round((inv.deadStockValue / (inv.totalStockValue || 1)) * 100)}%) · ${inv.hotCount} bán chạy · ${inv.slowCount} bán chậm · ${inv.lowStockCount} sắp hết`
      : `TỒN KHO: chưa có dữ liệu scraper`,
    advisory ? `` : '',
    advisory ? `CẦN NHẬP (gợi ý công thức, ${advisory.kpi.buyCount} mã ~${short(advisory.kpi.buyValue)}):` : '',
    ...(advisory ? advisory.buyList.slice(0, 8).map((i) => `- ${i.productCode} (${i.productName}): nhập ${i.suggestedQty}, bán ${i.avgDailySales.toFixed(1)}/ngày, còn ${Math.round(i.daysLeft)}n`) : []),
    advisory && advisory.liquidateList.length ? `NÊN XẢ (vốn đọng, ${advisory.kpi.liquidateCount} mã ~${short(advisory.kpi.liquidateValue)}):` : '',
    ...(advisory ? advisory.liquidateList.slice(0, 8).map((i) => `- ${i.productCode} (${i.productName}): tồn ${i.availableQty}, đọng ${short(i.stockValue)}, ${i.ageDays}n không bán`) : []),
  ].filter((l) => l !== '').join('\n');

  const system = `${STRATEGY_BRAIN}

=== NHIỆM VỤ LẦN NÀY (báo cáo COO hằng ngày) ===
Áp dụng KHUNG TƯ DUY 4 BƯỚC ở trên vào số liệu thật được cung cấp, rồi trả về DUY NHẤT một object JSON hợp lệ (không markdown, không chữ ngoài JSON):
{
  "summary": "3-4 câu (NỘI DUNG + PHÂN TÍCH): tình hình doanh thu/lợi nhuận tháng, vấn đề nổi cộm (vốn đọng, tháng tăng chậm), điều cần chú ý nhất",
  "restockSuggest": ["Ý TƯỞNG nhập thêm: mã/nhóm hàng nên nhập kèm lý do ngắn (ưu tiên theo danh sách CẦN NHẬP)", "..."],
  "slowMovers": ["Ý TƯỞNG xả hàng: mã/nhóm nên xả/giảm giá để giải phóng vốn đọng (theo danh sách NÊN XẢ)", "..."],
  "channelInsight": "KẾT LUẬN: kênh nên dồn ngân sách + 2-3 ý tưởng tăng doanh thu tháng tới"
}
Tiếng Việt, ngắn gọn, quyết đoán, bám sát con số. Dùng đúng mã SKU trong dữ liệu, KHÔNG bịa mã.`;

  const resp = await anthropic.messages.create({
    model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
    max_tokens: 1500,
    system,
    messages: [{ role: 'user', content: context }],
  });

  const textBlock = resp.content.find((c): c is Anthropic.TextBlock => c.type === 'text');
  const raw = textBlock?.text ?? '{}';

  let parsed: Partial<AiAnalysis> = {};
  try {
    parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
  } catch {
    parsed = { summary: raw.slice(0, 500) };
  }

  const analysis: AiAnalysis = {
    summary:        parsed.summary || 'Không phân tích được.',
    restockSuggest: Array.isArray(parsed.restockSuggest) ? parsed.restockSuggest : [],
    slowMovers:     Array.isArray(parsed.slowMovers) ? parsed.slowMovers : [],
    channelInsight: parsed.channelInsight || '',
    generatedAt:    new Date().toISOString(),
  };

  await patchTodaySnapshot({ ai: analysis });
  logger.info('[AI] Phân tích chiến lược hoàn tất');
  return analysis;
}
