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
import { fetchRevenue, computeProfitLoss } from '../lib/sheetClient';
import { getLatestSnapshot, patchTodaySnapshot, AiAnalysis } from './storageService';
import { logger } from '../lib/logger';

const anthropic   = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const REVENUE_GID = process.env.GOOGLE_SHEET_REVENUE_GID || '422540415';

const fmt = (n: number) => (n || 0).toLocaleString('vi-VN') + 'đ';

export async function runAiAnalysis(): Promise<AiAnalysis> {
  const monthNum = parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);

  const [rev, pl, snap] = await Promise.all([
    fetchRevenue({ gid: REVENUE_GID }),
    computeProfitLoss({ revenueGid: REVENUE_GID, monthNum }),
    getLatestSnapshot(),
  ]);

  const context = [
    `DOANH THU THÁNG — mục tiêu ${fmt(rev.targetGMV)}, đã đạt ${fmt(rev.actualGMV)} (${rev.pctTarget}%):`,
    `- Facebook: ${fmt(rev.byChannel.facebook)}`,
    `- Shopee: ${fmt(rev.byChannel.shopee)}`,
    `- TikTok: ${fmt(rev.byChannel.tiktok)}`,
    `- Website: ${fmt(rev.byChannel.web)}`,
    `- Doanh thu sơ mi (sản phẩm chủ lực): ${fmt(rev.byChannel.somi || 0)}`,
    ``,
    `LỜI/LỖ THEO KÊNH (tạm tính, chi phí = % kế hoạch × doanh thu):`,
    ...pl.channels.map((c) => `- ${c.channel}: doanh thu ${fmt(c.revenue)}, tổng chi phí ${fmt(c.totalCost)}, lợi nhuận ${fmt(c.profit)} (biên ${c.marginPct}%)`),
    `- TỔNG: lợi nhuận ${fmt(pl.totals.profit)} (biên ${pl.totals.marginPct}%)`,
    ``,
    `TỒN KHO: ${snap?.inventory ? `${snap.inventory.totalSkus} SKU, ${snap.inventory.lowStockCount} SKU sắp hết` : 'chưa có dữ liệu scraper'}`,
  ].join('\n');

  const system = `Bạn là chuyên gia phân tích vận hành & kinh doanh cho HUSSIO — thương hiệu thời trang nam công sở Việt Nam (sản phẩm chủ lực: áo sơ mi).
Dựa trên số liệu được cung cấp, trả về DUY NHẤT một object JSON hợp lệ (không kèm markdown, không giải thích ngoài JSON) theo cấu trúc:
{
  "summary": "2-3 câu tổng quan tình hình doanh thu & lợi nhuận tháng",
  "restockSuggest": ["gợi ý nhập hàng / sản phẩm nên đẩy mạnh, cụ thể", "..."],
  "slowMovers": ["kênh hoặc nhóm sản phẩm hiệu quả thấp / cần thận trọng", "..."],
  "channelInsight": "nhận định kênh & chiến dịch nào hiệu quả nhất, nên ưu tiên ngân sách vào đâu"
}
Tiếng Việt, ngắn gọn, thực tế, bám sát số liệu. Không bịa SKU nếu không có dữ liệu tồn kho.`;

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
