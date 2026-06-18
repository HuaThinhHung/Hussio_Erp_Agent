/**
 * ============================================================
 * historyService.ts — Chuỗi thời gian từ lịch sử snapshot (Phase 7 · P1)
 * ============================================================
 * Tài sản mạnh nhất của hệ thống là ~90 ngày snapshot tồn kho + doanh thu.
 * Service này biến chúng thành chuỗi thời gian + delta để anomalyService và
 * brainService phát hiện bất thường / chẩn đoán / dự báo.
 *
 * LƯU Ý dữ liệu:
 *  - revenue.actualGMV trong snapshot là TÍCH LŨY THÁNG → doanh thu/ngày phải
 *    lấy DELTA giữa 2 ngày liền kề CÙNG THÁNG (đổi tháng → bỏ qua, tránh âm).
 *  - Chỉ tính KPI tồn kho cho ngày có inventory thật (totalSkus > 0).
 * ============================================================
 */
import { getRecentSnapshots, InventoryItem } from './storageService';

export interface DailyKpi {
  date:             string;
  stockValue:       number;
  deadStockValue:   number;
  totalSkus:        number;
  lowStockCount:    number;
  slowCount:        number;
  hotCount:         number;
  revenueCumulative: number;      // actualGMV (tích lũy tháng)
  revenueDay:       number | null; // doanh thu trong ngày (delta cùng tháng)
  hasInventory:     boolean;
}

export interface SkuDelta {
  productCode:    string;
  productName:    string;
  color?:         string;
  size?:          string;
  availableNow:   number;
  availablePrev:  number;
  availableChange: number;        // now - prev (âm = đã bán bớt/giảm tồn)
  sold30Now:      number;
  velNow:         number;         // avgDailySales hiện tại
  velPrev:        number;
  velChangePct:   number | null;  // % thay đổi tốc độ bán
  daysLeft:       number;
  ageDays:        number;
  stockValueNow:  number;
  tagNow?:        string;
  tagPrev?:       string;
}

// ─── Thống kê cơ bản ──────────────────────────────────────
export function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
/** Độ lệch chuẩn MẪU (chia n-1) — đúng cho cỡ mẫu nhỏ (≤14 ngày), tránh z bị thổi phồng. */
export function stdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const sumSq = xs.reduce((a, x) => a + (x - m) ** 2, 0);
  return Math.sqrt(sumSq / (xs.length - 1));
}
/**
 * z-score của giá trị mới nhất so với baseline. Khi nền PHẲNG (std=0): mọi lệch
 * khác 0 đều là bất thường rõ → trả ±4 (vượt ngưỡng 2/3) thay vì 0 (bỏ sót đột biến).
 */
export function zScore(value: number, baseline: number[]): number {
  const sd = stdDev(baseline);
  const m = mean(baseline);
  if (sd === 0) return value === m ? 0 : (value > m ? 4 : -4);
  return (value - m) / sd;
}

const variantKey = (i: InventoryItem) => `${i.productCode}|${i.color ?? ''}|${i.size ?? ''}`;

/** Chuỗi KPI theo ngày (cũ → mới) để vẽ xu hướng + dò bất thường. */
export async function getDailyKpiSeries(days = 30): Promise<DailyKpi[]> {
  const snaps = await getRecentSnapshots(days); // cũ → mới
  const out: DailyKpi[] = [];
  let prevMonth: string | null = null;
  let prevCum = 0;

  for (const s of snaps) {
    const inv = s.inventory;
    const rev = s.revenue;
    const cum = rev?.actualGMV ?? 0;
    let revenueDay: number | null = null;
    // CHỈ tính delta khi đã có mốc trước CÙNG THÁNG (rev.month hợp lệ, không rỗng).
    // Ngày đầu chuỗi / đầu tháng / snapshot thiếu month → null (KHÔNG coi cả GMV
    // tích lũy là doanh thu 1 ngày → tránh đầu độc baseline z-score).
    if (rev && rev.month) {
      if (prevMonth !== null && rev.month === prevMonth) revenueDay = Math.max(0, cum - prevCum);
      prevMonth = rev.month;
      prevCum = cum;
    }
    out.push({
      date:             s.date,
      stockValue:       inv?.totalStockValue ?? 0,
      deadStockValue:   inv?.deadStockValue ?? 0,
      totalSkus:        inv?.totalSkus ?? 0,
      lowStockCount:    inv?.lowStockCount ?? 0,
      slowCount:        inv?.slowCount ?? 0,
      hotCount:         inv?.hotCount ?? 0,
      revenueCumulative: cum,
      revenueDay,
      hasInventory:     !!inv && inv.totalSkus > 0,
    });
  }
  return out;
}

/**
 * So 2 snapshot tồn kho cách nhau ~`window` ngày → delta theo từng biến thể SKU.
 * Dùng để bắt SKU tụt tồn nhanh / tốc độ bán nhảy vọt / mới rơi vào vốn đọng.
 */
export async function getSkuDeltas(window = 3): Promise<{ from: string; to: string; deltas: SkuDelta[] } | null> {
  // lấy dư vài ngày phòng khi có ngày rỗng inventory
  const snaps = (await getRecentSnapshots(window + 4)).filter((s) => s.inventory && s.inventory.totalSkus > 0);
  if (snaps.length < 2) return null;

  const cur = snaps[snaps.length - 1];
  // Chọn snapshot cũ theo SỐ NGÀY LỊCH (không phải số snapshot): mốc cách cur ~`window`
  // ngày; lấy snapshot mới nhất có ngày ≤ mốc đó, fallback cũ nhất trong cửa sổ.
  const targetTime = new Date(cur.date).getTime() - window * 86_400_000;
  let prev = snaps[0];
  for (let i = 0; i < snaps.length - 1; i++) {
    if (new Date(snaps[i].date).getTime() <= targetTime) prev = snaps[i];
    else break;
  }
  if (prev.date === cur.date) return null;

  const prevMap = new Map<string, InventoryItem>();
  for (const i of prev.inventory!.items ?? []) prevMap.set(variantKey(i), i);

  const deltas: SkuDelta[] = [];
  for (const c of cur.inventory!.items ?? []) {
    const p = prevMap.get(variantKey(c));
    if (!p) continue; // chỉ so SKU có ở cả 2 mốc
    const velNow  = c.avgDailySales ?? 0;
    const velPrev = p.avgDailySales ?? 0;
    deltas.push({
      productCode:     c.productCode,
      productName:     c.productName,
      color:           c.color,
      size:            c.size,
      availableNow:    c.availableQty,
      availablePrev:   p.availableQty,
      availableChange: c.availableQty - p.availableQty,
      sold30Now:       c.sold30 ?? 0,
      velNow,
      velPrev,
      velChangePct:    velPrev > 0 ? Math.round(((velNow - velPrev) / velPrev) * 100) : null,
      daysLeft:        c.daysLeft ?? 0,
      ageDays:         c.ageDays ?? 0,
      stockValueNow:   c.stockValue ?? 0,
      tagNow:          c.tag,
      tagPrev:         p.tag,
    });
  }
  return { from: prev.date, to: cur.date, deltas };
}
