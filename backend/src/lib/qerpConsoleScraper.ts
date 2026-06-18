/**
 * ============================================================
 * qerpConsoleScraper.ts — TỔNG QUAN KINH DOANH (Phase 2)
 * ============================================================
 * Bắt các endpoint TỔNG HỢP console/* của Q-ERP (Mr Hưng) khi mở trang
 * chủ/console — số trả về 1 phát, KHÔNG cần phân trang:
 *   • console/get/profit/data            → doanh thu · lãi gộp · tỷ suất · so cùng kỳ
 *   • console/get/immediately/sale/data  → doanh số hôm nay / hôm qua
 *   • console/get/ads/analysis/data      → chi phí ads · ACOS  → ROAS
 *   • console/get/ranking/shop/data      → xếp hạng các shop
 *   • console/get/inventory/data         → tổng tồn (giá trị)
 *   • console/query_backlog              → tồn đọng (mua/CSKH/thanh toán)
 *   • order/*ExceptionStatistics         → đơn lỗi
 *
 * Tên TRƯỜNG bên trong mỗi response được ánh xạ "best-effort" (dò nhiều key
 * ứng viên). Lần chạy thật đầu tiên lưu raw → data/qerp-console-raw.json để
 * chốt chính xác ánh xạ. capturedEndpoints cho biết đã bắt được gì.
 * ============================================================
 */
import { interceptEndpoints, saveModuleRaw } from './qerpModuleScraper';
import { BusinessOverview, ShopRankRow } from '../services/storageService';
import { logger } from '../lib/logger';

const BASE_URL = (process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com').replace(/\/$/, '');

/** Các trang chủ/console ứng viên — ghé hết để gom dồn widget console/*. */
const LANDING_URLS = [
  `${BASE_URL}/views/console`,
  `${BASE_URL}/views/home`,
  `${BASE_URL}/views/index/index`,
  `${BASE_URL}/views/`,
];

/** Lọc endpoint giá trị cao cho tab Tổng quan kinh doanh. */
function isOverviewEndpoint(p: string): boolean {
  return (
    p.includes('/biz/console/') ||
    p.includes('query_backlog') ||
    /exceptionstatistics/i.test(p) ||
    /\/biz\/warehouse\/getall/i.test(p)
  );
}

// ─── Helpers ánh xạ best-effort ──────────────────────────────

function toNum(v: unknown): number | undefined {
  if (typeof v === 'number') return isNaN(v) ? undefined : v;
  if (typeof v === 'string' && /-?\d/.test(v)) {
    const n = parseFloat(v.replace(/[^\d.-]/g, ''));
    return isNaN(n) ? undefined : n;
  }
  return undefined;
}

/** Lấy "result"/"data" lõi của 1 response Q-ERP (thường bọc trong { result } | { data }). */
function core(resp: unknown): Record<string, unknown> | null {
  if (!resp || typeof resp !== 'object') return null;
  const o = resp as Record<string, unknown>;
  if (o.result && typeof o.result === 'object' && !Array.isArray(o.result)) return o.result as Record<string, unknown>;
  if (o.data && typeof o.data === 'object' && !Array.isArray(o.data)) return o.data as Record<string, unknown>;
  return o;
}

/** Q-ERP trả tỷ lệ dạng PHÂN SỐ (0.3487) → đổi sang % (34.9). */
function pct(v: unknown): number | undefined {
  const n = toNum(v);
  return n === undefined ? undefined : Math.round(n * 1000) / 10;
}

/** Tổng của 1 endpoint *ExceptionStatistics → { result: { buckets, total } }. */
function bucketTotal(resp: unknown): number | undefined {
  const c = core(resp);
  return c ? toNum(c.total) : undefined;
}

/** Backlog Q-ERP là OBJECT LỒNG ({waitCommit, waitCheck,…}) → cộng các số con thành 1 tổng. */
function sumVals(o: unknown): number | undefined {
  const direct = toNum(o);
  if (direct !== undefined) return direct;
  if (!o || typeof o !== 'object') return undefined;
  const vals = Object.values(o as Record<string, unknown>)
    .map(toNum).filter((n): n is number => n !== undefined);
  return vals.length ? vals.reduce((a, b) => a + b, 0) : undefined;
}

/** Tìm mảng (vd danh sách shop) trong response. */
function findArray(resp: unknown): Record<string, unknown>[] {
  if (!resp || typeof resp !== 'object') return [];
  const o = resp as Record<string, unknown>;
  for (const cand of [o.result, o.data, o.list, o.rows]) {
    if (Array.isArray(cand)) return cand as Record<string, unknown>[];
  }
  for (const v of Object.values(o)) {
    if (v && typeof v === 'object') {
      for (const vv of Object.values(v as Record<string, unknown>)) {
        if (Array.isArray(vv) && vv.length && typeof vv[0] === 'object') return vv as Record<string, unknown>[];
      }
    }
  }
  return [];
}

/** Xếp hạng shop theo TÊN TRƯỜNG THẬT (console/get/ranking/shop/data). */
function mapShopRanking(rows: Record<string, unknown>[]): ShopRankRow[] {
  return rows.slice(0, 20).map((r) => ({
    shopName:    String(r.shopName ?? r.shopGroupName ?? ''),
    sales:       toNum(r.salesAmount) ?? 0,
    adsCost:     toNum(r.adsCost),
    grossProfit: toNum(r.grossProfit),
    platform:    r.platform ? String(r.platform) : undefined,
    manager:     r.shopManager ? String(r.shopManager) : undefined,
  })).filter((s) => s.shopName || s.sales);
}

// ─── Public: quét tổng quan kinh doanh ───────────────────────

export async function scrapeBusinessOverview(): Promise<BusinessOverview> {
  const { loggedIn, responses } = await interceptEndpoints({
    pageUrls: LANDING_URLS,
    match: isOverviewEndpoint,
    settleMs: 9000,   // widget console tải bất đồng bộ → chờ lâu hơn để bắt ĐỦ endpoint
  });

  const captured = Object.keys(responses);
  if (!loggedIn) {
    throw new Error('Không đăng nhập được Q-ERP để quét tổng quan kinh doanh (kiểm tra QERP_USERNAME/PASSWORD).');
  }

  // Lưu raw để soi field khi tinh chỉnh ánh xạ
  await saveModuleRaw('qerp-console-raw', {
    capturedAt: new Date().toISOString(),
    capturedEndpoints: captured,
    responses,
  });

  // Tìm response theo "đuôi" path (không phụ thuộc prefix /biz/console chính xác)
  const byTail = (tail: string): unknown =>
    responses[captured.find((p) => p.toLowerCase().includes(tail.toLowerCase())) ?? ''];

  // ── Ánh xạ theo TÊN TRƯỜNG THẬT (đã chốt từ qerp-console-raw 2026-06-18) ──
  const profitR  = core(byTail('console/get/profit/data'));
  const saleR    = core(byTail('immediately/sale/data'));
  const adsR     = core(byTail('ads/analysis/data'));
  const invR     = core(byTail('console/get/inventory/data'));
  const backlogR = core(byTail('query_backlog'));

  const sd     = (saleR?.todayData     ?? {}) as Record<string, unknown>;  // doanh số HÔM NAY
  const sy     = (saleR?.yesterdayData ?? {}) as Record<string, unknown>;  // doanh số HÔM QUA
  const adsVO  = (adsR?.adsDataVO      ?? {}) as Record<string, unknown>;  // ads (hiện null — không chạy ads QianYi)

  const revenueToday = toNum(sd.salesAmount);
  const adsCost      = toNum(adsVO.adsCost);

  // Đơn lỗi (sales order): mỗi endpoint trả { result: { buckets, total } }
  const oe = {
    lateDelivery: bucketTotal(byTail('deliverwarningstatistics')),          // giao trễ chờ duyệt
    shipError:    bucketTotal(byTail('onlineshipexceptionstatistics')),      // ship online lỗi
    refund:       bucketTotal(byTail('refundandtraceexceptionstatistics')),  // hoàn tiền / trace lỗi
    wmsError:     bucketTotal(byTail('send2wmsexceptionstatistics')),        // gửi WMS lỗi
  };
  const orderExceptions = Object.values(oe).some((v) => v !== undefined) ? oe : undefined;

  const overview: BusinessOverview = {
    scrapedAt: new Date().toISOString(),

    revenueToday,
    revenueYesterday: toNum(sy.salesAmount),
    grossProfit:      toNum(profitR?.grossProfit),
    grossMarginPct:   pct(profitR?.grossProfitRate),   // phân số → %
    revenueChainPct:  pct(profitR?.orderIncomeChain),  // so cùng kỳ (chain)

    adsCost,
    acosPct: pct(adsR?.acoASChain),

    backlog: backlogR ? {
      purchase: sumVals(backlogR.purchaseBacklog),
      cs:       sumVals(backlogR.customerServiceBacklog),
      payment:  sumVals(backlogR.paymentBacklog),
    } : undefined,

    orderExceptions,
    inventoryValue: toNum(invR?.totalCost),  // giá trị tồn theo VỐN
    shopRanking: mapShopRanking(findArray(byTail('ranking/shop/data'))),

    capturedEndpoints: captured,
  };

  // ROAS = doanh thu / chi phí ads (chỉ khi có ads thật)
  if (revenueToday && adsCost && adsCost > 0) {
    overview.roas = Math.round((revenueToday / adsCost) * 100) / 100;
  }

  const normalizedCount = [
    overview.revenueToday, overview.grossProfit, overview.grossMarginPct,
    overview.inventoryValue, overview.shopRanking?.length, orderExceptions ? 1 : 0,
  ].filter((v) => v !== undefined && v !== 0).length;

  // Ánh xạ đã CHỐT bằng dữ liệu thật → chỉ cảnh báo khi KHÔNG bắt được gì.
  if (normalizedCount === 0) {
    overview.note = `Đã bắt ${captured.length} endpoint nhưng chưa đọc được số — kiểm tra phiên/giao diện Q-ERP (xem data/qerp-console-raw.json).`;
  }

  logger.info(`[ConsoleScraper] ✅ Tổng quan KD: ${captured.length} endpoint, ${normalizedCount} nhóm số (refund/trace lỗi: ${oe.refund ?? '–'}).`);
  return overview;
}
