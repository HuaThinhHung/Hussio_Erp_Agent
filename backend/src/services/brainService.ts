/**
 * ============================================================
 * brainService.ts — BỘ NÃO AI: chẩn đoán + hành động hôm nay (Phase 7 · P6+P8)
 * ============================================================
 * Gộp MỌI tín hiệu đã TÍNH SẴN (bất thường, gợi ý nhập/xả, KPI kho, doanh thu,
 * xu hướng tháng, nhóm hàng) → 1 ngữ cảnh gọn → LLM (Gemini free / Claude) chẩn
 * đoán gốc rễ CROSS-MODULE và chốt "việc cần làm hôm nay" xếp theo tác động.
 *
 * Nguyên tắc: LLM chỉ DIỄN GIẢI số đã có (không bịa). Bất thường + KPI là CÔNG
 * THỨC (đáng tin), AI lo phần "vì sao" và "nên làm gì".
 * ============================================================
 */
import {
  getLatestInventorySnapshot, patchTodaySnapshot,
  BrainReport, BrainAction, Anomaly,
} from './storageService';
import { detectAnomalies } from './anomalyService';
import { buildPurchaseAdvisory } from './advisorService';
import { getDailyKpiSeries } from './historyService';
import { outcomeContextLine } from './outcomeService';
import { groupByCategory } from '../lib/categoryClassifier';
import { fetchRevenue, fetchMonthlyTrend } from '../lib/sheetClient';
import { generateJson, activeProvider } from './llmProvider';
import { STRATEGY_BRAIN } from './strategyBrain';
import { logger } from '../lib/logger';

const short = (n: number) =>
  !n ? '0đ'
    : n >= 1e9 ? (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ'
    : n >= 1e6 ? Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr'
    : Math.round(n).toLocaleString('vi-VN') + 'đ';

function monthNumVN(): number {
  return parseInt(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).split('-')[1], 10);
}

/** Gói tín hiệu đã tính (để hiển thị/chẩn đoán). */
export interface BrainSignals {
  anomalies: Anomaly[];
  kpi: { stockValue: number; deadStockValue: number; deadPct: number; lowStockCount: number; turnover: number; revenuePctTarget: number };
}

async function buildContext(): Promise<{ context: string; anomalies: Anomaly[]; kpi: BrainReport['kpi']; dataAsOf: string }> {
  const monthNum = monthNumVN();
  const [snap, advisory, anomalies, rev, trend, series, outcomeLine] = await Promise.all([
    getLatestInventorySnapshot(),
    buildPurchaseAdvisory(),
    detectAnomalies(),
    fetchRevenue().catch(() => null),
    fetchMonthlyTrend().catch(() => []),
    getDailyKpiSeries(14).catch(() => []),
    outcomeContextLine().catch(() => ''),
  ]);
  void monthNum;

  const inv = snap?.inventory;
  const items = inv?.items ?? [];
  const dataAsOf = snap?.date ?? 'chưa có';

  const kpi = {
    stockValue:      inv?.totalStockValue ?? 0,
    deadStockValue:  inv?.deadStockValue ?? 0,
    lowStockCount:   inv?.lowStockCount ?? 0,
    turnover:        advisory?.kpi.turnover ?? 0,
    revenuePctTarget: rev?.pctTarget ?? 0,
  };
  const deadPct = kpi.stockValue > 0 ? Math.round((kpi.deadStockValue / kpi.stockValue) * 100) : 0;

  // Nhóm hàng (suy từ tên) — top theo vốn đọng
  const groups = groupByCategory(items).slice(0, 6);

  // Xu hướng vốn đọng 14 ngày (đầu → cuối)
  const invSeries = series.filter((s) => s.hasInventory);
  const deadTrend = invSeries.length >= 2
    ? `${short(invSeries[0].deadStockValue)} → ${short(invSeries[invSeries.length - 1].deadStockValue)} trong ${invSeries.length} ngày`
    : 'chưa đủ lịch sử';

  const slowMonths = (trend ?? [])
    .filter((t) => t.growthYoY !== null && (t.growthYoY as number) < 0)
    .map((t) => `T${t.month} (${t.growthYoY}% so 2025)`);

  const lines: string[] = [
    `NGÀY DỮ LIỆU: ${dataAsOf}`,
    ``,
    `KPI KHO: tồn ${short(kpi.stockValue)} · vốn đọng ${short(kpi.deadStockValue)} (${deadPct}%) · sắp hết ${kpi.lowStockCount} mã · vòng quay ${kpi.turnover} lần/th · xu hướng vốn đọng ${deadTrend}`,
    inv ? `Phân loại: hot ${inv.hotCount} · mới ${inv.newCount} · chậm ${inv.slowCount} · sắp hết ${inv.lowStockCount}` : 'Chưa có snapshot tồn kho.',
    ``,
    `NHÓM HÀNG (suy từ tên — theo vốn tồn):`,
    ...groups.map((g) => `- ${g.group}: ${g.count} mã · tồn ${short(g.stockValue)} · ${g.slowCount} mã ế`),
    ``,
    rev ? `DOANH THU T${rev.month}: đạt ${short(rev.actualGMV)}/${short(rev.targetGMV)} (${rev.pctTarget}%) · FB ${short(rev.byChannel.facebook)} · Shopee ${short(rev.byChannel.shopee)} · TikTok ${short(rev.byChannel.tiktok)} · Web ${short(rev.byChannel.web)}${rev.byChannel.somi ? ' · Sỉ ' + short(rev.byChannel.somi) : ''}` : 'DOANH THU: chưa đọc được Sheet.',
    slowMonths.length ? `Tháng tăng trưởng ÂM so 2025: ${slowMonths.join(', ')}` : `Các tháng đều ≥ cùng kỳ 2025.`,
    ``,
    `BẤT THƯỜNG (tính bằng công thức — ${anomalies.length}):`,
    ...(anomalies.length ? anomalies.slice(0, 10).map((a) => `- [${a.severity}] ${a.title} — ${a.detail}`) : ['- (không có bất thường nổi bật)']),
    ``,
    outcomeLine || '',  // BỘ NHỚ KẾT QUẢ: khuyến nghị trước hiệu quả tới đâu (tự học)
    advisory ? `GỢI Ý (công thức): cần nhập ${advisory.kpi.buyCount} mã ~${short(advisory.kpi.buyValue)} · nên xả ${advisory.kpi.liquidateCount} mã ~${short(advisory.kpi.liquidateValue)}` : 'GỢI Ý: chưa có (thiếu snapshot).',
    ...(advisory ? advisory.buyList.slice(0, 6).map((i) => `  · NHẬP ${i.productCode} (${i.productName}): còn ${Math.round(i.daysLeft)}n, nhập ${i.suggestedQty}`) : []),
    ...(advisory ? advisory.liquidateList.slice(0, 5).map((i) => `  · XẢ ${i.productCode} (${i.productName}): đọng ${short(i.stockValue)}, ${i.ageDays}n không bán`) : []),
  ];

  return { context: lines.filter((l) => l !== undefined).join('\n'), anomalies, kpi, dataAsOf };
}

const SYSTEM = `${STRATEGY_BRAIN}

=== NHIỆM VỤ LẦN NÀY (Bộ não AI — chẩn đoán + hành động hôm nay) ===
Bạn nhận các tín hiệu ĐÃ TÍNH SẴN (KPI kho, bất thường công thức, gợi ý nhập/xả, doanh thu, nhóm hàng). KHÔNG bịa số/mã ngoài dữ liệu. Hãy NỐI các tín hiệu rời rạc lại để tìm GỐC RỄ (vd: vốn đọng tăng vì nhóm X tồn lâu đúng lúc doanh thu kênh Y chậm), rồi chốt việc cần làm hôm nay theo TÁC ĐỘNG TỚI TIỀN MẶT/DOANH THU.

Trả về DUY NHẤT một JSON hợp lệ (không markdown, không chữ ngoài JSON):
{
  "health": "critical | attention | stable",
  "diagnosis": "3-5 câu chẩn đoán GỐC RỄ, nối ít nhất 2 nguồn dữ liệu, bám số thật",
  "actionsToday": [ { "priority": 1, "action": "việc cụ thể (mã/nhóm/kênh + số lượng/mức)", "why": "vì sao, kèm số", "impact": "tác động kỳ vọng (vd thu hồi ~X / tránh mất doanh thu mã Y)" } ],
  "watchList": ["điều cần theo dõi 1", "..."]
}
actionsToday: 3-5 việc, priority 1 = làm trước. Tiếng Việt, quyết đoán, bám số.`;

export async function buildBrainReport(): Promise<BrainReport> {
  const { context, anomalies, kpi, dataAsOf } = await buildContext();

  let parsed: Partial<BrainReport> = {};
  try {
    const raw = await generateJson({ system: SYSTEM, user: context, maxTokens: 1800 });
    parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
  } catch (e) {
    logger.warn(`[Brain] LLM lỗi/parse lỗi: ${(e as Error).message} — trả báo cáo dựa công thức.`);
  }

  // LLM output KHÔNG tin cậy → validate từng phần tử (không cast bừa).
  const rawActions: unknown[] = Array.isArray(parsed.actionsToday) ? (parsed.actionsToday as unknown[]) : [];
  const actionsToday: BrainAction[] = rawActions
    .map((a) => (a ?? {}) as Record<string, unknown>)
    .filter((a) => typeof a.action === 'string' && (a.action as string).trim().length > 0)
    .slice(0, 6)
    .map((a, i) => ({
      priority: i + 1,                       // đánh số lại — miễn nhiễm LLM trùng/thiếu priority
      action: String(a.action),
      why: String(a.why ?? ''),
      impact: String(a.impact ?? ''),
    }));
  const rawWatch: unknown[] = Array.isArray(parsed.watchList) ? (parsed.watchList as unknown[]) : [];
  const watchList: string[] = rawWatch
    .filter((w) => typeof w === 'string' && (w as string).trim().length > 0)
    .map((w) => String(w))
    .slice(0, 6);

  const health: BrainReport['health'] =
    (parsed.health === 'critical' || parsed.health === 'attention' || parsed.health === 'stable')
      ? parsed.health
      : (anomalies.some((a) => a.severity === 'high') ? 'attention' : 'stable');

  const report: BrainReport = {
    generatedAt:  new Date().toISOString(),
    dataAsOf,
    provider:     activeProvider(),
    health,
    diagnosis:    parsed.diagnosis || 'Chưa tạo được chẩn đoán (AI lỗi). Xem danh sách bất thường + gợi ý nhập/xả bên dưới.',
    anomalies,
    actionsToday,
    watchList,
    kpi:          { ...kpi, deadStockValue: kpi?.deadStockValue ?? 0 } as BrainReport['kpi'],
  };

  await patchTodaySnapshot({ brain: report }).catch(() => {});
  logger.info(`[Brain] ✅ Báo cáo bộ não: health=${report.health}, ${anomalies.length} bất thường, ${actionsToday.length} hành động.`);
  return report;
}
