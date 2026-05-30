import type { ChatApiResponse } from '@/types';

/**
 * Suy ra địa chỉ backend.
 * - Khi mở app từ máy/điện thoại khác trong công ty (LAN) → gọi backend ở CÙNG host
 *   với trang web (vd http://192.168.1.50:3001), không phải localhost của máy người xem.
 * - Nếu NEXT_PUBLIC_BACKEND_URL được set tới 1 địa chỉ thật (không phải localhost) → tôn trọng nó.
 */
function resolveBackendUrl(): string {
  const env = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (typeof window === 'undefined') return env || 'http://localhost:3001';
  if (env && !/localhost|127\.0\.0\.1/.test(env)) return env;
  return `${window.location.protocol}//${window.location.hostname}:3001`;
}

const BACKEND_URL = resolveBackendUrl();
const BASE = `${BACKEND_URL}/api`;

// ─── Mã truy cập (khi bật APP_ACCESS_CODE ở backend) ──────
const ACCESS_KEY = 'hussio_access_code';
export function getAccessCode(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(ACCESS_KEY) || '';
}
export function setAccessCode(code: string): void {
  if (typeof window !== 'undefined') window.localStorage.setItem(ACCESS_KEY, code.trim());
}
export function clearAccessCode(): void {
  if (typeof window !== 'undefined') window.localStorage.removeItem(ACCESS_KEY);
}
function authHeaders(): Record<string, string> {
  const c = getAccessCode();
  return c ? { 'x-access-code': c } : {};
}
/** Kiểm tra mã truy cập / gate. Ném lỗi nếu 401 (cần mã). */
export const checkAccess = () =>
  apiFetch<{ success: boolean; gate: boolean }>('/auth/check');

// ─── Fetch wrapper (no axios — avoids Node.js bundle issues in Next.js) ────

type Params = Record<string, string | number | boolean | null | undefined>;

function buildQS(params: Params): string {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `?${qs}` : '';
}

async function apiFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...((init?.headers as Record<string, string>) || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const get  = <T>(path: string, params?: Params) => apiFetch<T>(params ? `${path}${buildQS(params)}` : path);
const post = <T>(path: string, body?: unknown)  => apiFetch<T>(path, { method: 'POST',   body: JSON.stringify(body) });
const del  = <T>(path: string, body?: unknown)  => apiFetch<T>(path, { method: 'DELETE', body: JSON.stringify(body) });

// ════════════════════════════════════════════════════════
// CHAT
// ════════════════════════════════════════════════════════

export async function sendMessage(
  message: string,
  conversationId?: string,
  history?: { role: 'user' | 'assistant'; content: string }[]
): Promise<ChatApiResponse> {
  return post<ChatApiResponse>('/chat', { message, conversationId, history });
}

/** Streaming SSE chat — returns abort function */
export function createStreamingChat(
  message: string,
  conversationId?: string,
  onChunk?:  (chunk: { type: string; data: string }) => void,
  onDone?:   (convId: string) => void,
  onError?:  (err: string) => void
) {
  const controller = new AbortController();

  fetch(`${BACKEND_URL}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ message, conversationId }),
    signal: controller.signal,
  })
    .then(async (response) => {
      const reader = response.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value);
        for (const line of text.split('\n')) {
          if (line.startsWith('data: ')) {
            try {
              const parsed = JSON.parse(line.slice(6)) as { type: string; data?: string; conversationId?: string };
              if (parsed.type === 'done') {
                onDone?.(parsed.conversationId ?? '');
              } else {
                onChunk?.(parsed as { type: string; data: string });
              }
            } catch { /* ignore SSE parse errors */ }
          }
        }
      }
    })
    .catch((err: Error) => {
      if (err.name !== 'AbortError') onError?.(err.message);
    });

  return () => controller.abort();
}

// ════════════════════════════════════════════════════════
// INVENTORY — Tồn kho
// ════════════════════════════════════════════════════════

export const getInventory     = (params?: { productCode?: string; warehouseCode?: string }) =>
  get('/erp/inventory', params);

export const getLowStock      = (threshold = 10) =>
  get('/erp/inventory/lowstock', { threshold });

export const getLocationStock = (params?: { productCode?: string; warehouseCode?: string }) =>
  get('/erp/inventory/location', params);

export const getStockLog      = (params?: { productCode?: string; warehouseCode?: string; startTime?: string; endTime?: string }) =>
  get('/erp/inventory/log', params);

// ════════════════════════════════════════════════════════
// OUTBOUND ORDERS — Đơn xuất kho
// ════════════════════════════════════════════════════════

export const getOrders = (params?: { orderStatus?: string; startTime?: string; endTime?: string }) =>
  get('/erp/orders', params);

export const getUnshippedOrders = () =>
  get('/erp/orders/unshipped');

export const getOrderDetail = (orderNumber: string) =>
  get(`/erp/orders/${encodeURIComponent(orderNumber)}`);

export const createOutboundOrder = (payload: {
  orderNumber:     string;
  warehouseCode:   string;
  carrier:         string;
  shippingService?: string;
  recipientName:   string;
  recipientPhone?: string;
  address:         string;
  city:            string;
  state:           string;
  zipCode:         string;
  countryCode:     string;
  items:           Array<{ productCode: string; qty: number }>;
  remark?:         string;
}) => post('/erp/orders', payload);

export const cancelOrder = (orderNumber: string, reason?: string) =>
  del(`/erp/orders/${encodeURIComponent(orderNumber)}`, { reason });

// ════════════════════════════════════════════════════════
// INBOUND ORDERS (ASN) — Đơn nhập kho
// ════════════════════════════════════════════════════════

export const getInboundOrders = (params?: { asnStatus?: string; startTime?: string; endTime?: string }) =>
  get('/erp/inbound', params);

export const createInboundOrder = (payload: {
  warehouseCode: string;
  asnNumber:     string;
  expectedDate?: string;
  items:         Array<{ productCode: string; expectedQty: number }>;
  remark?:       string;
}) => post('/erp/inbound', payload);

export const cancelInboundOrder = (asnNumber: string, reason?: string) =>
  del(`/erp/inbound/${encodeURIComponent(asnNumber)}`, { reason });

// ════════════════════════════════════════════════════════
// PRODUCTS / WAREHOUSE / CARRIER
// ════════════════════════════════════════════════════════

export const getProducts   = (params?: { productCode?: string; productName?: string }) =>
  get('/erp/products', params);

export const getWarehouses = () => get('/erp/warehouses');

export const getCarriers   = () => get('/erp/carriers');

// ════════════════════════════════════════════════════════
// Q-ERP SUMMARY — Dashboard tổng hợp
// ════════════════════════════════════════════════════════

export interface ErpSummaryData {
  inventory: {
    totalSkus:      number;
    totalQty:       number;
    totalAvailable: number;
    totalFrozen:    number;
    totalOnway:     number;
    totalDamaged:   number;
    lowStockCount:  number;
  };
  orders:       { unshippedCount: number };
  timestamp:    string;
  qerpConnected: boolean;
}

export const getErpSummary = () =>
  apiFetch<{ success: boolean; data: ErpSummaryData }>('/erp/summary').catch(() => null);

export const testQerpConnection = () =>
  apiFetch<{ success: boolean; message?: string; error?: string }>('/erp/test-connection').catch(() => null);

export const checkHealth = async (): Promise<boolean> => {
  try {
    const res = await fetch(`${BACKEND_URL}/health`);
    const json = await res.json() as { status?: string };
    return json?.status === 'ok';
  } catch { return false; }
};

// ════════════════════════════════════════════════════════
// SYSTEM — Trạng thái kết nối & báo cáo
// ════════════════════════════════════════════════════════

export interface ApiStatusData {
  claude:   { ok: boolean; label: string };
  qerp:     { ok: boolean; label: string };
  telegram: { ok: boolean; label: string };
}

export const getSystemStatus = () =>
  apiFetch<{ success: boolean; data: ApiStatusData }>('/status').catch(() => null);

// ════════════════════════════════════════════════════════
// DATA PIVOT — Google Sheet doanh thu + snapshot Q-ERP
// ════════════════════════════════════════════════════════

export interface RevenueChannelBreakdown {
  facebook: number; shopee: number; tiktok: number; web: number; somi?: number;
}
export interface RevenueData {
  month: string;
  targetGMV: number;
  actualGMV: number;
  pctTarget: number;
  byChannel: RevenueChannelBreakdown;
  daily?: Array<{ day: number; actual: number; target?: number }>;
  source: string;
  note?: string;
}
export interface InventorySnap {
  warehouseCode: string; totalSkus: number; totalQty: number;
  totalAvailable: number; totalOnway: number; lowStockCount: number;
}
export interface AiAnalysis {
  summary: string; restockSuggest: string[]; slowMovers: string[];
  channelInsight: string; generatedAt: string;
}
export interface DaySnapshot {
  date: string;
  scrapedAt: string;
  revenue?: RevenueData;
  inventory?: InventorySnap;
  ai?: AiAnalysis;
  collected: { revenue: boolean; inventory: boolean; cost: boolean };
}

export const getDataLatest = () =>
  apiFetch<{ success: boolean; data: DaySnapshot | null }>('/data/latest').catch(() => null);

export const getRevenueLive = () =>
  apiFetch<{ success: boolean; data: RevenueData }>('/data/revenue').catch(() => null);

export const getDataTrend = (days = 30) =>
  apiFetch<{ success: boolean; data: Array<{ date: string; actualGMV: number; targetGMV: number; totalSkus: number; lowStock: number }> }>(`/data/trend?days=${days}`).catch(() => null);

export const collectDataNow = () =>
  post<{ success: boolean; data: DaySnapshot; errors: string[] }>('/data/collect');

export interface ChannelPL {
  channel: string; revenue: number; cogs: number; sellCost: number;
  totalCost: number; profit: number; marginPct: number;
}
export interface ProfitLoss {
  month: number;
  channels: ChannelPL[];
  totals: { revenue: number; cogs: number; sellCost: number; totalCost: number; profit: number; marginPct: number };
  note: string;
}

export const getProfitLoss = () =>
  apiFetch<{ success: boolean; data: ProfitLoss }>('/data/pl').catch(() => null);

export const runAiAnalysisApi = () =>
  post<{ success: boolean; data: AiAnalysis }>('/data/analyze');

export interface MonthlyTrendPoint {
  month: number;
  target2026: number;
  actual2026: number;
  actual2025: number;
  growthYoY: number | null;
  pctTarget: number;
}

export const getMonthlyTrend = () =>
  apiFetch<{ success: boolean; data: MonthlyTrendPoint[] }>('/data/monthly-trend').catch(() => null);

export const triggerTelegramReport = () =>
  post<{ success: boolean; message?: string; error?: string }>('/erp/report/trigger');

// ════════════════════════════════════════════════════════
// PHÂN TÍCH HÀNG HOÁ — tồn kho phân loại từ Q-ERP scrape
// ════════════════════════════════════════════════════════

export type StockTag = 'hot' | 'new' | 'slow' | 'low' | 'normal';

export interface AnalysisItem {
  productCode: string;
  productName: string;
  color?: string;
  size?: string;
  availableQty: number;
  totalQty: number;
  onwayQty: number;
  avgDailySales: number;
  sold30: number;
  daysLeft: number;
  ageDays: number;
  costPrice: number;
  stockValue: number;
  tag: StockTag;
}

export interface InventoryAnalysis {
  scrapedAt: string;
  warehouseCode: string;
  totalSkus: number;
  totalQty: number;
  totalAvailable: number;
  totalOnway: number;
  totalStockValue: number;
  deadStockValue: number;
  deadStockPct: number;
  hotCount: number;
  newCount: number;
  slowCount: number;
  lowStockCount: number;
  normalCount: number;
  bestSellers: AnalysisItem[];
  restock: AnalysisItem[];
  deadStock: AnalysisItem[];
  newArrivals: AnalysisItem[];
}

export const getInventoryAnalysis = () =>
  apiFetch<{ success: boolean; data: InventoryAnalysis | null; message?: string }>('/data/inventory-analysis').catch(() => null);

export interface InventoryFull {
  scrapedAt: string;
  warehouseCode: string;
  totalSkus: number; totalQty: number; totalAvailable: number; totalOnway: number;
  lowStockCount: number; hotCount: number; newCount: number; slowCount: number;
  items: AnalysisItem[];
}

export const getInventoryFull = () =>
  apiFetch<{ success: boolean; data: InventoryFull | null; message?: string }>('/data/inventory-full').catch(() => null);

export interface InventoryTrendPoint {
  date: string; stockValue: number; deadStockValue: number;
  totalSkus: number; lowStockCount: number; slowCount: number;
}

export const getInventoryTrend = (days = 60) =>
  apiFetch<{ success: boolean; data: InventoryTrendPoint[] }>(`/data/inventory-trend?days=${days}`).catch(() => null);

export const scrapeInventoryNow = () =>
  post<{ success: boolean; data?: unknown; error?: string }>('/data/scrape');

// ════════════════════════════════════════════════════════
// KẾT NỐI Q-ERP — đăng nhập / trạng thái (không cần terminal)
// ════════════════════════════════════════════════════════

export interface QerpStatus {
  hasAuth:      boolean;
  loginState:   'idle' | 'waiting' | 'success' | 'error';
  loginMessage: string;
  lastScrapeAt: string | null;
  totalSkus:    number;
}

export const getQerpStatus = () =>
  apiFetch<{ success: boolean; data: QerpStatus }>('/data/qerp-status').catch(() => null);

export const startQerpLoginApi = () =>
  post<{ success: boolean; data: { state: string; message: string } }>('/data/qerp-login');

// ════════════════════════════════════════════════════════
// GỢI Ý NHẬP HÀNG — Purchasing Advisor (tính bằng công thức)
// ════════════════════════════════════════════════════════

export type AdvisorAction = 'BUY_URGENT' | 'BUY' | 'HOLD' | 'WATCH' | 'LIQUIDATE';

export interface AdvisorItem {
  productCode: string; productName: string; color?: string; size?: string;
  availableQty: number; onwayQty: number; avgDailySales: number; sold30: number;
  daysLeft: number; ageDays: number; costPrice: number; stockValue: number;
  action: AdvisorAction; suggestedQty: number; buyValue: number; reason: string;
}

export interface PurchaseAdvisory {
  generatedAt: string | null;
  params: { leadTimeDays: number; safetyDays: number; targetCoverDays: number };
  kpi: {
    buyCount: number; buyValue: number;
    liquidateCount: number; liquidateValue: number;
    watchCount: number; holdCount: number;
    totalStockValue: number; deadStockValue: number;
    monthlyCogs: number; turnover: number;
  };
  buyList: AdvisorItem[];
  liquidateList: AdvisorItem[];
}

export const getPurchaseAdvisory = () =>
  apiFetch<{ success: boolean; data: PurchaseAdvisory | null; message?: string }>('/data/purchase-advisory').catch(() => null);
