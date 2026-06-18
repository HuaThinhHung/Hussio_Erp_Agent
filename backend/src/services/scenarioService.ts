/**
 * ============================================================
 * scenarioService.ts — Mô phỏng WHAT-IF nhập hàng (Phase 7)
 * ============================================================
 * Trả lời "nếu nhập X cái mã Y thì sao?" bằng CÔNG THỨC (không cần AI):
 *  • Hàng về sau ~lead-time ngày — có kịp trước khi CHÁY HÀNG không?
 *  • Cần bao nhiêu VỐN (≈ số lượng × giá vốn).
 *  • Sau khi nhập trữ đủ bán ~mấy ngày.
 * Gộp mọi biến thể (màu/size) của 1 mã. AI/chat gọi qua tool simulate_purchase.
 * ============================================================
 */
import { getLatestInventorySnapshot } from './storageService';

const LEAD_TIME_DAYS = Number(process.env.ADVISOR_LEAD_TIME_DAYS || 20);

export interface PurchaseScenario {
  query:        string;
  qty:          number;
  leadDays:     number;
  found:        boolean;
  matched:      number;       // số biến thể khớp
  productCodes: string[];     // các mã gộp (rút gọn)
  availableNow: number;       // tổng tồn khả dụng
  onway:        number;       // tổng đang về
  velPerDay:    number;       // tổng tốc độ bán/ngày
  daysCoverNow: number | null;// (tồn+đang về)/vel hiện tại
  stockoutBeforeArrival: boolean; // có cháy hàng TRƯỚC khi lô mới về không
  daysToStockout: number | null;  // còn ~mấy ngày là hết (nếu đang bán)
  capitalNeeded: number;      // qty × giá vốn đại diện
  coverageAfterDays: number | null; // (tồn+đang về+qty)/vel sau khi nhập
  note:         string;
}

export async function simulatePurchase(
  query: string, qty: number, leadDays?: number,
): Promise<PurchaseScenario | { error: string }> {
  const snap = await getLatestInventorySnapshot();
  if (!snap?.inventory) return { error: 'Chưa có dữ liệu tồn kho. Cần quét Q-ERP trước.' };

  const q = (query || '').trim().toLowerCase();
  if (!q) return { error: 'Cần cung cấp mã/tên sản phẩm để mô phỏng.' };
  const n = Math.max(0, Math.round(qty || 0));
  const lead = leadDays && leadDays > 0 ? Math.round(leadDays) : LEAD_TIME_DAYS;

  const items = (snap.inventory.items ?? []).filter(
    (i) => i.productCode.toLowerCase().includes(q) || (i.productName || '').toLowerCase().includes(q),
  );
  if (!items.length) {
    return {
      query, qty: n, leadDays: lead, found: false, matched: 0, productCodes: [],
      availableNow: 0, onway: 0, velPerDay: 0, daysCoverNow: null,
      stockoutBeforeArrival: false, daysToStockout: null, capitalNeeded: 0, coverageAfterDays: null,
      note: `Không tìm thấy mã/tên khớp "${query}" trong snapshot tồn kho gần nhất.`,
    };
  }

  const availableNow = items.reduce((s, i) => s + (i.availableQty || 0), 0);
  const onway        = items.reduce((s, i) => s + (i.onwayQty || 0), 0);
  const velPerDay    = items.reduce((s, i) => s + (i.avgDailySales || 0), 0);
  const costs        = items.map((i) => i.costPrice || 0).filter((c) => c > 0);
  const avgCost      = costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length) : 0;

  const effective = availableNow + onway;
  const daysCoverNow = velPerDay > 0 ? Math.round((effective / velPerDay) * 10) / 10 : null;
  const daysToStockout = velPerDay > 0 ? Math.round((availableNow / velPerDay) * 10) / 10 : null;
  const stockoutBeforeArrival = velPerDay > 0 ? (effective / velPerDay) < lead : false;
  const coverageAfterDays = velPerDay > 0 ? Math.round(((effective + n) / velPerDay) * 10) / 10 : null;
  const capitalNeeded = n * avgCost;

  const codes = Array.from(new Set(items.map((i) => i.productCode)));
  const fmt = (x: number) => Math.round(x).toLocaleString('vi-VN') + 'đ';

  let note: string;
  if (velPerDay <= 0) {
    note = `Mã này gần như KHÔNG bán (30 ngày). Tồn ${availableNow}${onway ? ` (+${onway} đang về)` : ''}. Nhập thêm ${n} cái cần ~${fmt(capitalNeeded)} — cân nhắc kỹ vì hàng đang ế, dễ chôn vốn.`;
  } else {
    const riskTxt = stockoutBeforeArrival
      ? `⚠️ CÓ NGUY CƠ CHÁY HÀNG: chỉ đủ bán ~${daysCoverNow} ngày nhưng lô mới ${lead} ngày mới về → nên đẩy nhanh đặt hàng / tìm nguồn gấp.`
      : `Đủ bán ~${daysCoverNow} ngày, lô mới về sau ${lead} ngày → KHÔNG đứt hàng trong thời gian chờ.`;
    note = `Bán ${velPerDay.toFixed(1)}/ngày. ${riskTxt} Nhập ${n} cái (~${fmt(capitalNeeded)} vốn) → sau khi về trữ đủ bán ~${coverageAfterDays} ngày.`;
  }

  return {
    query, qty: n, leadDays: lead, found: true, matched: items.length,
    productCodes: codes.slice(0, 10),
    availableNow, onway, velPerDay: Math.round(velPerDay * 10) / 10,
    daysCoverNow, stockoutBeforeArrival, daysToStockout,
    capitalNeeded, coverageAfterDays, note,
  };
}
