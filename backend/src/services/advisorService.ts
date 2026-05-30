/**
 * ============================================================
 * Advisor Service — Gợi ý nhập hàng (KHÔNG cần AI/credit)
 * ============================================================
 * Tính bằng công thức tồn kho cổ điển từ snapshot Q-ERP:
 *   - Điểm đặt hàng lại (reorder point) = tốc độ bán × (lead time + safety)
 *   - Nếu (tồn + đang về) ≤ reorder point  → NÊN NHẬP, gợi ý số lượng đủ bán ~N ngày
 *   - Hàng gần như không bán + tồn lâu      → NÊN XẢ (giải phóng vốn đọng)
 * Có thể gắn thêm AI Claude ở tầng trên khi có credit (đọc cùng dữ liệu này).
 * ============================================================
 */
import { getLatestInventorySnapshot, InventoryItem } from './storageService';

// Tham số (có thể chỉnh qua .env)
const LEAD_TIME_DAYS   = Number(process.env.ADVISOR_LEAD_TIME_DAYS   || 20); // SX + về kho
const SAFETY_DAYS      = Number(process.env.ADVISOR_SAFETY_DAYS      || 10); // tồn an toàn
const TARGET_COVER_DAYS = Number(process.env.ADVISOR_TARGET_COVER_DAYS || 45); // muốn trữ đủ bán ~N ngày
const DEAD_AGE_DAYS    = Number(process.env.ADVISOR_DEAD_AGE_DAYS    || 60); // tồn lâu = ế

export type AdvisorAction = 'BUY_URGENT' | 'BUY' | 'HOLD' | 'WATCH' | 'LIQUIDATE';

export interface AdvisorItem {
  productCode:   string;
  productName:   string;
  color?:        string;
  size?:         string;
  availableQty:  number;
  onwayQty:      number;
  avgDailySales: number;
  sold30:        number;
  daysLeft:      number;
  ageDays:       number;
  costPrice:     number;
  stockValue:    number;
  action:        AdvisorAction;
  suggestedQty:  number;   // số lượng nên nhập (0 nếu không nhập)
  buyValue:      number;   // suggestedQty × costPrice
  reason:        string;
}

function fmtShort(n: number): string {
  if (!n) return '0đ';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return Math.round(n).toLocaleString('vi-VN') + 'đ';
}

/** Làm tròn lên bội số 10 cho dễ đặt hàng */
function roundUp10(n: number): number {
  return Math.max(0, Math.ceil(n / 10) * 10);
}

function classify(it: InventoryItem): AdvisorItem {
  const vel       = it.avgDailySales ?? 0;
  const stock     = it.availableQty;
  const incoming  = it.onwayQty ?? 0;
  const effective = stock + incoming;
  const daysLeft  = it.daysLeft ?? 0;
  const ageDays   = it.ageDays ?? 0;
  const costPrice = it.costPrice ?? 0;
  const stockValue = it.stockValue ?? 0;
  const reorderPoint = vel * (LEAD_TIME_DAYS + SAFETY_DAYS);

  let action: AdvisorAction = 'HOLD';
  let suggestedQty = 0;
  let reason = '';

  if (vel > 0) {
    if (effective <= reorderPoint) {
      const targetStock = vel * (LEAD_TIME_DAYS + TARGET_COVER_DAYS);
      suggestedQty = roundUp10(targetStock - effective);
      action = stock <= 0 ? 'BUY_URGENT' : 'BUY';
      const coverNow = daysLeft && daysLeft < 999 ? `còn ~${Math.round(daysLeft)} ngày` : 'sắp hết';
      reason = `Bán ${vel.toFixed(1)}/ngày, ${coverNow}${incoming > 0 ? ` (+${incoming} đang về)` : ''}. Nhập ~${suggestedQty} cái cho đủ bán ${TARGET_COVER_DAYS} ngày.`;
    } else {
      action = 'HOLD';
      reason = `Đang bán ${vel.toFixed(1)}/ngày, còn đủ ~${Math.round(daysLeft)} ngày — chưa cần nhập.`;
    }
  } else {
    // không phát sinh bán trong 30 ngày
    if (stock > 0 && ageDays >= DEAD_AGE_DAYS) {
      action = 'LIQUIDATE';
      reason = `Tồn ${stock} cái, ~${ageDays} ngày gần như không bán. Vốn đọng ${fmtShort(stockValue)} — nên giảm giá/xả.`;
    } else if (stock > 0) {
      action = 'WATCH';
      reason = `Chưa bán 30 ngày, hàng còn mới (~${ageDays} ngày). Theo dõi thêm trước khi quyết định.`;
    } else {
      action = 'HOLD';
      reason = `Hết hàng & không có nhu cầu bán gần đây.`;
    }
  }

  return {
    productCode: it.productCode, productName: it.productName,
    color: it.color, size: it.size,
    availableQty: stock, onwayQty: incoming,
    avgDailySales: vel, sold30: it.sold30 ?? 0,
    daysLeft, ageDays, costPrice, stockValue,
    action, suggestedQty, buyValue: suggestedQty * costPrice, reason,
  };
}

export interface PurchaseAdvisory {
  generatedAt: string | null;
  params: { leadTimeDays: number; safetyDays: number; targetCoverDays: number };
  kpi: {
    buyCount: number; buyValue: number;
    liquidateCount: number; liquidateValue: number;
    watchCount: number; holdCount: number;
    totalStockValue: number; deadStockValue: number;
    monthlyCogs: number; turnover: number; // vòng quay/tháng
  };
  buyList: AdvisorItem[];
  liquidateList: AdvisorItem[];
}

/** Tạo bảng gợi ý nhập/xả từ snapshot tồn kho mới nhất. */
export async function buildPurchaseAdvisory(): Promise<PurchaseAdvisory | null> {
  const snap = await getLatestInventorySnapshot();
  if (!snap?.inventory) return null;

  const inv   = snap.inventory;
  const items = (inv.items ?? []).map(classify);

  const buys = items.filter((i) => i.action === 'BUY_URGENT' || i.action === 'BUY');
  const liqs = items.filter((i) => i.action === 'LIQUIDATE');
  const watch = items.filter((i) => i.action === 'WATCH');
  const hold = items.filter((i) => i.action === 'HOLD');

  // Nhập gấp trước → theo số ngày còn bán tăng dần, rồi tốc độ bán giảm dần
  buys.sort((a, b) => {
    const rank = (x: AdvisorItem) => (x.action === 'BUY_URGENT' ? 0 : 1);
    return rank(a) - rank(b) || (a.daysLeft - b.daysLeft) || (b.avgDailySales - a.avgDailySales);
  });
  liqs.sort((a, b) => b.stockValue - a.stockValue);

  const monthlyCogs = items.reduce((s, i) => s + i.sold30 * i.costPrice, 0);
  const turnover    = inv.totalStockValue > 0 ? Math.round((monthlyCogs / inv.totalStockValue) * 100) / 100 : 0;

  return {
    generatedAt: snap.scrapedAt,
    params: { leadTimeDays: LEAD_TIME_DAYS, safetyDays: SAFETY_DAYS, targetCoverDays: TARGET_COVER_DAYS },
    kpi: {
      buyCount:        buys.length,
      buyValue:        buys.reduce((s, i) => s + i.buyValue, 0),
      liquidateCount:  liqs.length,
      liquidateValue:  liqs.reduce((s, i) => s + i.stockValue, 0),
      watchCount:      watch.length,
      holdCount:       hold.length,
      totalStockValue: inv.totalStockValue,
      deadStockValue:  inv.deadStockValue,
      monthlyCogs,
      turnover,
    },
    buyList:       buys.slice(0, 80),
    liquidateList: liqs.slice(0, 80),
  };
}
