/**
 * ============================================================
 * outcomeService.ts — BỘ NHỚ KẾT QUẢ (tự học) — Phase 8
 * ============================================================
 * Đối chiếu CHẨN ĐOÁN/BẤT THƯỜNG mà Bộ não AI báo TRƯỚC ĐÂY với THỰC TẾ hiện
 * tại: "vốn đọng tuần trước 2.37 tỷ → giờ 2.30 tỷ (đã giảm)", "mã X cảnh báo
 * sắp cháy → đã nhập thêm/đã hết". Giúp đánh giá khuyến nghị có hiệu quả không,
 * và nuôi lại ngữ cảnh cho brain (không lặp lại lời khuyên đã làm).
 *
 * Tính bằng CÔNG THỨC trên lịch sử snapshot — không cần AI.
 * ============================================================
 */
import {
  getRecentSnapshots, getLatestInventorySnapshot, BrainReport, Anomaly, InventoryItem,
} from './storageService';

export type OutcomeStatus = 'improved' | 'same' | 'worse' | 'unknown';

export interface OutcomeItem {
  title:   string;
  thenText: string;
  nowText:  string;
  status:  OutcomeStatus;
}
export interface OutcomeReview {
  generatedAt:       string;
  basedOnReportDate: string | null;   // ngày brain được dùng làm mốc so sánh
  daysElapsed:       number;
  items:             OutcomeItem[];
  summary:           string;
}

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN') + 'đ';
const short = (n: number) =>
  !n ? '0đ' : n >= 1e9 ? (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ'
    : n >= 1e6 ? Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr' : fmt(n);

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

/** So 1 chỉ số "giảm là tốt" (vốn đọng, số sắp hết…) → trạng thái. */
function statusLowerBetter(then: number, now: number): OutcomeStatus {
  if (then === 0 && now === 0) return 'same';
  const rel = then > 0 ? (now - then) / then : (now > 0 ? 1 : 0);
  if (rel <= -0.05) return 'improved';
  if (rel >= 0.05) return 'worse';
  return 'same';
}

/** Đối chiếu 1 bất thường cũ với SKU/KPI hiện tại. */
function reviewAnomaly(a: Anomaly, curItems: Map<string, InventoryItem>, curInv: { deadStockValue: number; lowStockCount: number; slowCount: number }): OutcomeItem | null {
  // SKU-level
  if (a.scope === 'sku' && a.productCode) {
    const it = curItems.get(a.productCode);
    if (a.metric === 'velocity') { // trước cảnh báo "sắp cháy hàng"
      if (!it) return { title: a.title, thenText: `tồn ${a.baseline}/bán nhanh`, nowText: 'không còn trong kho', status: 'worse' };
      const days = it.daysLeft ?? 0;
      const status: OutcomeStatus = it.availableQty <= 0 ? 'worse' : days > 14 ? 'improved' : 'same';
      return { title: a.title, thenText: `còn ~${Math.round(a.value)} ngày`, nowText: it.availableQty <= 0 ? 'ĐÃ HẾT HÀNG' : `tồn ${it.availableQty}, còn ~${Math.round(days)} ngày`, status };
    }
    if (a.metric === 'deadstock') { // trước cảnh báo "vừa thành hàng chậm"
      if (!it) return { title: a.title, thenText: short(a.value), nowText: 'không còn — đã xả/bán hết', status: 'improved' };
      const status = statusLowerBetter(a.value, it.stockValue ?? 0);
      return { title: a.title, thenText: `vốn đọng ${short(a.value)}`, nowText: `tồn ${it.availableQty}, vốn ${short(it.stockValue ?? 0)}`, status };
    }
    return null;
  }
  // KPI-level
  let now: number | undefined;
  if (a.metric === 'deadStockValue') now = curInv.deadStockValue;
  else if (a.metric === 'lowStockCount') now = curInv.lowStockCount;
  else if (a.metric === 'slowCount') now = curInv.slowCount;
  if (now === undefined) return { title: a.title, thenText: String(a.value), nowText: 'chưa đánh giá được', status: 'unknown' };
  const money = a.metric === 'deadStockValue';
  return {
    title: a.title,
    thenText: money ? short(a.value) : String(a.value),
    nowText: money ? short(now) : String(now),
    status: statusLowerBetter(a.value, now),
  };
}

export async function buildOutcomeReview(minAgeDays = 3): Promise<OutcomeReview> {
  const snaps = (await getRecentSnapshots(30)).filter((s) => s.brain);
  const curSnap = await getLatestInventorySnapshot();
  const generatedAt = new Date().toISOString();

  if (!snaps.length || !curSnap?.inventory) {
    return { generatedAt, basedOnReportDate: null, daysElapsed: 0, items: [],
      summary: 'Chưa đủ lịch sử Bộ não AI để đối chiếu kết quả. Cần ít nhất 1 báo cáo brain cũ + snapshot hiện tại.' };
  }

  const today = curSnap.date;
  // chọn brain CŨ NHẤT đủ tuổi (>= minAgeDays); nếu không có thì brain cũ nhất hiện có
  const aged = snaps.filter((s) => daysBetween(s.date, today) >= minAgeDays);
  const ref = (aged[0] ?? snaps[0]);
  const past = ref.brain as BrainReport;
  const daysElapsed = daysBetween(ref.date, today);

  const inv = curSnap.inventory;
  const curItems = new Map<string, InventoryItem>();
  for (const i of inv.items ?? []) if (!curItems.has(i.productCode)) curItems.set(i.productCode, i);
  const curInv = { deadStockValue: inv.deadStockValue, lowStockCount: inv.lowStockCount, slowCount: inv.slowCount };

  const items: OutcomeItem[] = [];

  // 1) So KPI tổng thể (lúc brain báo vs giờ)
  if (past.kpi) {
    items.push({
      title: 'Vốn đọng (hàng chậm)',
      thenText: short(past.kpi.deadStockValue), nowText: short(inv.deadStockValue),
      status: statusLowerBetter(past.kpi.deadStockValue, inv.deadStockValue),
    });
    items.push({
      title: 'Số SKU sắp hết',
      thenText: String(past.kpi.lowStockCount), nowText: String(inv.lowStockCount),
      status: statusLowerBetter(past.kpi.lowStockCount, inv.lowStockCount),
    });
  }

  // 2) Đối chiếu từng bất thường brain đã báo
  for (const a of past.anomalies ?? []) {
    const r = reviewAnomaly(a, curItems, curInv);
    if (r) items.push(r);
  }

  const improved = items.filter((i) => i.status === 'improved').length;
  const worse    = items.filter((i) => i.status === 'worse').length;
  const summary = `Đối chiếu báo cáo Bộ não ngày ${ref.date} (${daysElapsed} ngày trước): ${improved} mục đã CẢI THIỆN, ${worse} mục XẤU ĐI, ${items.length - improved - worse} mục giữ nguyên/chưa rõ.`;

  return { generatedAt, basedOnReportDate: ref.date, daysElapsed, items, summary };
}

/** Tóm tắt 1 dòng cho ngữ cảnh brain (tự học): khuyến nghị trước hiệu quả tới đâu. */
export async function outcomeContextLine(): Promise<string> {
  try {
    const r = await buildOutcomeReview();
    if (!r.basedOnReportDate) return '';
    const top = r.items.filter((i) => i.status !== 'same' && i.status !== 'unknown').slice(0, 4)
      .map((i) => `${i.title}: ${i.thenText}→${i.nowText} (${i.status === 'improved' ? 'cải thiện' : 'xấu đi'})`);
    return `KẾT QUẢ KHUYẾN NGHỊ TRƯỚC (${r.basedOnReportDate}, ${r.daysElapsed}n trước): ${r.summary}${top.length ? ' — ' + top.join('; ') : ''}`;
  } catch {
    return '';
  }
}
