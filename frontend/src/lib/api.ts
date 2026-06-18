import type { ChatApiResponse } from '@/types';

/**
 * Gọi backend theo SAME-ORIGIN (qua Next rewrites trong next.config.mjs → backend 3001).
 * → Chỉ cần MỘT địa chỉ là chạy đủ: localhost, LAN, tunnel (trycloudflare), hay tên miền.
 * Nếu NEXT_PUBLIC_BACKEND_URL trỏ tới 1 host THẬT (không phải localhost) thì tôn trọng nó.
 */
const ENV_BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || '';
const BACKEND_URL = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(ENV_BACKEND) ? '' : ENV_BACKEND;
const BASE = `${BACKEND_URL}/api`;

// ─── Đăng nhập tài khoản (admin · ceo) — token phiên ──────
const TOKEN_KEY = 'hussio_auth_token';
const USER_KEY  = 'hussio_auth_user';

export interface AuthUser { username: string; role: string }

export function getToken(): string {
  if (typeof window === 'undefined') return '';
  return window.localStorage.getItem(TOKEN_KEY) || '';
}
export function getCurrentUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try { const s = window.localStorage.getItem(USER_KEY); return s ? (JSON.parse(s) as AuthUser) : null; }
  catch { return null; }
}
export function clearAuth(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}
function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { 'x-auth-token': t } : {};
}

export interface AuthCheck { success: boolean; gate: boolean; authenticated: boolean; user?: AuthUser }
/** Trạng thái cổng đăng nhập + phiên hiện tại. */
export const checkAccess = () => apiFetch<AuthCheck>('/auth/check');

/** Đăng nhập bằng tài khoản + mật khẩu → lưu token + user. Ném lỗi nếu sai. */
export async function login(username: string, password: string): Promise<AuthUser> {
  const res = await apiFetch<{ success: boolean; token?: string; user?: AuthUser; error?: string }>(
    '/auth/login', { method: 'POST', body: JSON.stringify({ username: username.trim(), password }) }
  );
  if (!res.success || !res.token || !res.user) throw new Error(res.error || 'Đăng nhập thất bại');
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(TOKEN_KEY, res.token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(res.user));
  }
  return res.user;
}

// ─── Fetch wrapper (no axios — avoids Node.js bundle issues in Next.js) ────

async function apiFetch<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...((init?.headers as Record<string, string>) || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string; needLogin?: boolean };
    // Token hết hạn/không hợp lệ GIỮA CHỪNG (CHỈ khi đang có phiên) → xoá phiên + phát
    // event để AccessGate hiện lại màn đăng nhập. KHÔNG reload() — reload gây VÒNG LẶP
    // tải lại (mount → 401 → reload → mount → 401 …). Bỏ qua chính endpoint login.
    if (res.status === 401 && body?.needLogin && path !== '/auth/login'
        && typeof window !== 'undefined' && getToken()) {
      clearAuth();
      window.dispatchEvent(new Event('hussio-auth-expired'));
    }
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

const post = <T>(path: string, body?: unknown) => apiFetch<T>(path, { method: 'POST', body: JSON.stringify(body) });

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

export interface ScrapeLogEntry {
  ts: string; date: string; success: boolean; skuCount: number;
  errors: string[]; durationMs?: number;
}
export const getScrapeLog = () =>
  apiFetch<{ success: boolean; data: ScrapeLogEntry[] }>('/data/scrape-log').catch(() => null);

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

// ════════════════════════════════════════════════════════
// TỔNG QUAN KINH DOANH — Q-ERP console/* (Phase 2)
// ════════════════════════════════════════════════════════

export interface ShopRankRow {
  shopName: string; sales: number; adsCost?: number;
  grossProfit?: number; platform?: string; manager?: string;
}
export interface BusinessOverview {
  scrapedAt: string;
  revenueToday?: number; revenueYesterday?: number;
  grossProfit?: number; grossMarginPct?: number; revenueChainPct?: number;
  adsCost?: number; acosPct?: number; roas?: number;
  backlog?: { purchase?: number; cs?: number; payment?: number };
  orderExceptions?: { lateDelivery?: number; shipError?: number; refund?: number; wmsError?: number };
  inventoryValue?: number;
  shopRanking?: ShopRankRow[];
  capturedEndpoints: string[];
  raw?: Record<string, unknown>;
  note?: string;
}

export const getBusinessOverview = () =>
  apiFetch<{ success: boolean; data: BusinessOverview | null; message?: string }>('/data/business-overview').catch(() => null);

export const scrapeOverviewNow = () =>
  post<{ success: boolean; data?: BusinessOverview; error?: string }>('/data/scrape-overview');

/** Dữ liệu thô console/* (đọc theo yêu cầu, không nằm trong payload mặc định) */
export const getBusinessOverviewRaw = () =>
  apiFetch<{ success: boolean; data: Record<string, unknown> | null; message?: string }>('/data/business-overview-raw').catch(() => null);

// ════════════════════════════════════════════════════════
// BỘ NÃO AI — bất thường + chẩn đoán + hành động hôm nay (Phase 7)
// ════════════════════════════════════════════════════════

export interface Anomaly {
  id: string;
  scope: 'kpi' | 'sku';
  metric: string;
  severity: 'high' | 'medium' | 'low';
  direction: 'up' | 'down';
  title: string;
  detail: string;
  value: number;
  baseline: number;
  zScore?: number;
  productCode?: string;
}
export interface BrainAction { priority: number; action: string; why: string; impact: string }
export interface BrainReport {
  generatedAt: string;
  dataAsOf: string;
  provider: string;
  health: 'critical' | 'attention' | 'stable';
  diagnosis: string;
  anomalies: Anomaly[];
  actionsToday: BrainAction[];
  watchList: string[];
  kpi?: { stockValue: number; deadStockValue: number; lowStockCount: number; turnover: number; revenuePctTarget: number };
}

export const getAnomalies = () =>
  apiFetch<{ success: boolean; data: Anomaly[] }>('/data/anomalies').catch(() => null);

export const getBrain = () =>
  apiFetch<{ success: boolean; data: BrainReport | null; message?: string }>('/data/brain').catch(() => null);

export const generateBrain = () =>
  post<{ success: boolean; data: BrainReport }>('/data/brain');

// ─── Sức khỏe dữ liệu ─────────────────────────────────────
export type HealthStatus = 'ok' | 'warn' | 'error';
export interface HealthItem { key: string; label: string; status: HealthStatus; detail: string; lastUpdated?: string }
export interface DataHealth { generatedAt: string; overall: HealthStatus; items: HealthItem[] }

export const getDataHealth = () =>
  apiFetch<{ success: boolean; data: DataHealth }>('/data/health').catch(() => null);

// ════════════════════════════════════════════════════════
// CHIẾN LƯỢC AI — Strategic Advisor Report
// ════════════════════════════════════════════════════════

export interface StrategyPurchaseItem {
  productCode: string; productName: string; color?: string; size?: string;
  daysLeft: number; currentQty: number; suggestedQty: number; reason: string;
}
export interface StrategyLiquidationItem {
  productCode: string; productName: string; color?: string;
  currentQty: number; stockValue: number; ageDays: number; method: string; reason: string;
}
export interface StrategyChannelItem {
  status: 'good' | 'average' | 'weak';
  revenue: number; pct: number; margin?: number;
  actions: string[];
}
export interface StrategyRisk {
  severity: 'high' | 'medium' | 'low';
  title: string; description: string; mitigation: string;
}
export interface StrategyWeeklyAction {
  priority: number; action: string; why: string; impact: string;
}
export interface StrategyReport {
  generatedAt: string;
  period: string;
  urgency: 'critical' | 'attention' | 'stable';
  overview: string;
  highlights: string[];
  purchasing: {
    summary: string;
    urgent: StrategyPurchaseItem[];
    recommend: StrategyPurchaseItem[];
  };
  liquidation: {
    summary: string;
    items: StrategyLiquidationItem[];
  };
  channels: {
    facebook: StrategyChannelItem;
    shopee:   StrategyChannelItem;
    tiktok:   StrategyChannelItem;
    web:      StrategyChannelItem;
  };
  risks: StrategyRisk[];
  weeklyActions: StrategyWeeklyAction[];
}

export const getStrategyReport = () =>
  apiFetch<{ success: boolean; data: StrategyReport | null; message?: string }>('/data/strategy').catch(() => null);

export const generateStrategyReport = () =>
  post<{ success: boolean; data: StrategyReport }>('/data/strategy');

// ════════════════════════════════════════════════════════
// BÁO CÁO 4 KÊNH — Google Sheet con (Facebook · Shopee · TikTok · Web)
// ════════════════════════════════════════════════════════

export type ChannelName = 'facebook' | 'shopee' | 'tiktok' | 'web';

export interface SheetTab { name: string; gid: string }

export interface ChannelInfo { id: ChannelName; label: string }

export const listChannels = () =>
  apiFetch<{ success: boolean; data: ChannelInfo[] }>('/data/channels').catch(() => null);

export const listChannelTabsApi = (channel: ChannelName) =>
  apiFetch<{ success: boolean; data: { channel: ChannelName; label: string; tabs: SheetTab[] } }>(
    `/data/channel/${channel}/tabs`,
  ).catch(() => null);

export const fetchChannelTabApi = (channel: ChannelName, gid: string) =>
  apiFetch<{ success: boolean; data: { channel: ChannelName; gid: string; rows: string[][] } }>(
    `/data/channel/${channel}/tabs/${gid}`,
  ).catch(() => null);

export interface WebDailyPoint {
  day: number; date: string;
  targetRev: number; actualRev: number; pctDay: number;
  traffic: number; crPct: number; adsCost: number;
}
export interface WebMonthSummary {
  month: number; monthLabel: string; gid: string;
  targetRev: number; actualRev: number; pctTarget: number;
  status: 'exceed' | 'met' | 'miss';
  trafficAvg: number; crPctAvg: number;
  daily: WebDailyPoint[];
}
export interface WebDashboardData {
  channel: 'web'; generatedAt: string;
  currentMonth: WebMonthSummary | null;
  allMonths: WebMonthSummary[];
  yearlyTarget: { year: number; total: number; fromMucTieuSheet: number };
  warnings: string[];
}

export const getWebDashboard = () =>
  apiFetch<{ success: boolean; data: WebDashboardData }>('/data/channel/web/dashboard').catch(() => null);

export interface ShopeeDailyPoint {
  day: number; date: string;
  targetGMV: number; actualGMV: number; nmv: number;
  orders: number; aov: number; crPct: number;
  traffic: number; ctrPct: number; adsGMV: number; pctDay: number;
}
export interface ShopeeMonthSummary {
  tabName: string; gid: string; monthLabel: string;
  targetGMV: number; actualGMV: number; pctTarget: number;
  status: 'exceed' | 'met' | 'miss';
  totalOrders: number; totalAdsGMV: number;
  avgAOV: number; avgCRPct: number; avgCTRPct: number; avgTraffic: number;
  daysWithData: number;
  daily: ShopeeDailyPoint[];
}
export interface ShopeeDashboardData {
  channel: 'shopee'; generatedAt: string;
  current: ShopeeMonthSummary | null;
  allMonths: ShopeeMonthSummary[];
  warnings: string[];
}

export const getShopeeDashboard = () =>
  apiFetch<{ success: boolean; data: ShopeeDashboardData }>('/data/channel/shopee/dashboard').catch(() => null);

export interface TikTokTargetDaily {
  day: number; date: string;
  affiliate: number; vsa: number; ttms: number; livestream: number; total: number;
}
export interface TikTokActualDaily {
  day: number; date: string;
  gmv: number; nmv: number; refund: number; cogs: number; profit: number;
}
export interface TikTokMonthSummary {
  month: number; monthLabel: string;
  trackingTab?: { name: string; gid: string };
  pivotTab?:    { name: string; gid: string };
  targetTotal?: number;
  targetByChannel?: { affiliate: number; vsa: number; ttms: number; livestream: number };
  targetDaily?: TikTokTargetDaily[];
  actualGMV?: number; actualNMV?: number; actualRefund?: number; actualCOGS?: number; profit?: number;
  actualDaily?: TikTokActualDaily[];
  daysWithActual: number;
  pctTarget?: number;
  status?: 'exceed' | 'met' | 'miss';
}
export interface TikTokDashboardData {
  channel: 'tiktok'; generatedAt: string;
  current: TikTokMonthSummary | null;
  allMonths: TikTokMonthSummary[];
}

export const getTikTokDashboard = () =>
  apiFetch<{ success: boolean; data: TikTokDashboardData }>('/data/channel/tiktok/dashboard').catch(() => null);

export interface FacebookDailyPoint { day: number; date: string; revenue: number }
export interface FacebookProduct {
  sku: string; name: string; qty: number; revenue: number;
  stockAvailable?: number; variantCount?: number; dailySales?: number;
  daysLeft?: number; stockTag?: 'low' | 'ok' | 'none';
}
export interface FacebookMonthSummary {
  month: number; monthLabel: string;
  totalRevenue: number; daysWithData: number; avgPerDay: number;
  daily: FacebookDailyPoint[];
  topProducts: FacebookProduct[];
}
export interface FacebookDashboardData {
  channel: 'facebook'; generatedAt: string;
  current: FacebookMonthSummary | null;
  allMonths: FacebookMonthSummary[];
}

export const getFacebookDashboard = () =>
  apiFetch<{ success: boolean; data: FacebookDashboardData }>('/data/channel/facebook/dashboard').catch(() => null);
