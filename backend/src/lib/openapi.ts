/**
 * OpenAPI 3.0 spec (hand-authored) cho backend HUSSIO ERP Agent.
 * Phục vụ Swagger UI tại GET /api/docs và JSON thô tại GET /api/openapi.json.
 *
 * Giữ DRY bằng helper op()/res200(): mỗi endpoint chỉ khai báo tag + tóm tắt +
 * (tuỳ chọn) tham số. Response mặc định là envelope { success, data } để gọn —
 * chi tiết shape xem types trong storageService.ts / api client frontend.
 */

const SUCCESS_SCHEMA = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: true },
    data: { description: 'Payload tuỳ endpoint (object hoặc mảng)' },
  },
};
const ERROR_SCHEMA = {
  type: 'object',
  properties: {
    success: { type: 'boolean', example: false },
    error: { type: 'string' },
  },
};

const jsonBody = (ref = '#/components/schemas/Success') => ({
  'application/json': { schema: { $ref: ref } },
});

const res200 = (description = 'Thành công') => ({
  '200': { description, content: jsonBody() },
});

/** Build 1 operation. extra: parameters / requestBody / security / responses ghi đè. */
function op(tag: string, summary: string, extra: Record<string, unknown> = {}) {
  return { tags: [tag], summary, responses: res200(summary), ...extra };
}

/** Query param helper. */
const q = (name: string, description: string, schema: Record<string, unknown> = { type: 'string' }, required = false) =>
  ({ name, in: 'query', description, required, schema });

/** Path param helper. */
const p = (name: string, description: string, schema: Record<string, unknown> = { type: 'string' }) =>
  ({ name, in: 'path', description, required: true, schema });

/** Endpoint công khai (không cần token). */
const PUBLIC = { security: [] as unknown[] };

export const openapiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'HUSSIO ERP Agent API',
    version: '1.0.0',
    description:
      'API nội bộ trung tâm điều hành HUSSIO: tồn kho Q-ERP (scrape), doanh thu Google Sheet, ' +
      'tổng quan kinh doanh, gợi ý nhập/xả, bộ não AI, chat & báo cáo Telegram.\n\n' +
      '**Xác thực:** hầu hết endpoint `/api/*` cần header `x-auth-token` (lấy từ `POST /api/auth/login`). ' +
      'Các endpoint công khai: `/health`, `/api/status`, `/api/auth/*`, `/api/docs`.',
  },
  servers: [{ url: '/', description: 'Same-origin (localhost:3001 hoặc qua tunnel)' }],
  tags: [
    { name: 'System', description: 'Sức khỏe & trạng thái cấu hình' },
    { name: 'Auth', description: 'Đăng nhập tài khoản admin/ceo (token HMAC)' },
    { name: 'Chat', description: 'Chat AI (tool-use) + streaming' },
    { name: 'Inventory', description: 'Tồn kho Q-ERP: phân loại, chi tiết, xu hướng' },
    { name: 'Revenue', description: 'Doanh thu & lời/lỗ từ Google Sheet' },
    { name: 'Business', description: 'Tổng quan kinh doanh realtime (Q-ERP console)' },
    { name: 'AI Brain', description: 'Bất thường · chẩn đoán · chiến lược · sức khỏe dữ liệu' },
    { name: 'Advisor', description: 'Gợi ý nhập/xả + mô phỏng nhập hàng (công thức)' },
    { name: 'Q-ERP', description: 'Đăng nhập & quét Q-ERP, thu thập snapshot' },
    { name: 'Channels', description: 'Báo cáo 4 kênh từ Google Sheet con' },
    { name: 'Telegram', description: 'Kích hoạt báo cáo / test Telegram' },
  ],
  components: {
    securitySchemes: {
      AuthToken: { type: 'apiKey', in: 'header', name: 'x-auth-token', description: 'Token phiên từ /api/auth/login' },
    },
    schemas: { Success: SUCCESS_SCHEMA, Error: ERROR_SCHEMA },
  },
  security: [{ AuthToken: [] }],
  paths: {
    // ── System ──
    '/health': { get: op('System', 'Health check', PUBLIC) },
    '/api/status': { get: op('System', 'Cờ cấu hình AI / Q-ERP / Telegram', PUBLIC) },

    // ── Auth ──
    '/api/auth/check': { get: op('Auth', 'Trạng thái cổng đăng nhập + phiên hiện tại', PUBLIC) },
    '/api/auth/login': {
      post: op('Auth', 'Đăng nhập → token phiên', {
        ...PUBLIC,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password'],
                properties: { username: { type: 'string', example: 'admin' }, password: { type: 'string', example: 'hussio2026' } },
              },
            },
          },
        },
      }),
    },

    // ── Chat ──
    '/api/chat': {
      post: op('Chat', 'Chat AI (tool-use, trả lời 1 lần)', {
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['message'],
                properties: {
                  message: { type: 'string', example: 'Mã nào sắp hết cần nhập gấp?' },
                  conversationId: { type: 'string' },
                  history: { type: 'array', items: { type: 'object' } },
                },
              },
            },
          },
        },
      }),
    },
    '/api/chat/stream': { post: op('Chat', 'Chat AI streaming (SSE)') },

    // ── Inventory ──
    '/api/data/latest': { get: op('Inventory', 'Snapshot mới nhất (doanh thu + tồn kho + AI)') },
    '/api/data/inventory-analysis': { get: op('Inventory', 'Phân loại hàng (hot/new/slow/low + vốn đọng)') },
    '/api/data/inventory-full': { get: op('Inventory', 'Toàn bộ SKU (rút gọn) từ snapshot gần nhất') },
    '/api/data/inventory-trend': {
      get: op('Inventory', 'Xu hướng giá trị tồn / vốn đọng / sắp hết', {
        parameters: [q('days', 'Số ngày lịch sử', { type: 'integer', default: 60 })],
      }),
    },
    '/api/data/scrape-log': { get: op('Inventory', 'Nhật ký các lần quét tồn kho') },

    // ── Revenue ──
    '/api/data/revenue': { get: op('Revenue', 'Doanh thu LIVE từ Google Sheet') },
    '/api/data/pl': {
      get: op('Revenue', 'Lời/lỗ từng kênh', { parameters: [q('month', 'Tháng (1-12), mặc định tháng hiện tại', { type: 'integer' })] }),
    },
    '/api/data/monthly-trend': { get: op('Revenue', 'Xu hướng nhiều tháng + so cùng kỳ 2025') },

    // ── Business ──
    '/api/data/business-overview': { get: op('Business', 'Tổng quan KD (console/*): doanh số · lãi gộp · ads/ROAS · top shop') },
    '/api/data/business-overview-raw': { get: op('Business', 'Dữ liệu thô console/* (đọc theo yêu cầu)') },
    '/api/data/scrape-overview': { post: op('Business', 'Quét tổng quan KD ngay (console/*)') },

    // ── AI Brain ──
    '/api/data/anomalies': { get: op('AI Brain', 'Bất thường so lịch sử (z-score, công thức)') },
    '/api/data/brain': {
      get: op('AI Brain', 'Báo cáo Bộ não AI đã lưu (chẩn đoán + hành động)'),
      post: op('AI Brain', 'Sinh báo cáo Bộ não AI (LLM) → lưu snapshot'),
    },
    '/api/data/strategy': {
      get: op('AI Brain', 'Báo cáo chiến lược đã lưu'),
      post: op('AI Brain', 'Sinh báo cáo chiến lược (LLM)'),
    },
    '/api/data/health': { get: op('AI Brain', 'Sức khỏe dữ liệu (độ tươi · đứng số · đứt quãng)') },
    '/api/data/analyze': { post: op('AI Brain', 'Claude phân tích chiến lược → lưu snapshot.ai') },

    // ── Advisor ──
    '/api/data/purchase-advisory': { get: op('Advisor', 'Gợi ý BUY/LIQUIDATE + KPI vòng quay kho') },
    '/api/data/simulate-purchase': {
      get: op('Advisor', 'Mô phỏng what-if nhập hàng', {
        parameters: [
          q('query', 'Mã/tên cần mô phỏng', { type: 'string' }, true),
          q('qty', 'Số lượng nhập', { type: 'integer' }),
          q('leadDays', 'Số ngày chờ hàng về', { type: 'integer' }),
        ],
      }),
    },

    // ── Q-ERP ──
    '/api/data/qerp-status': { get: op('Q-ERP', 'Trạng thái phiên Q-ERP + lần quét gần nhất') },
    '/api/data/qerp-login': { post: op('Q-ERP', 'Mở cửa sổ đăng nhập Q-ERP (chạy nền trên máy chủ)') },
    '/api/data/scrape': { post: op('Q-ERP', 'Quét tồn kho ngay') },
    '/api/data/collect': { post: op('Q-ERP', 'Thu thập ngay (sheet + scrape) → lưu snapshot') },
    '/api/data/sheet-webhook': { post: op('Q-ERP', 'Google Apps Script gọi khi Sheet đổi (token riêng)', PUBLIC) },

    // ── Channels ──
    '/api/data/channels': { get: op('Channels', 'Danh sách kênh có dashboard') },
    '/api/data/channel/{channel}/tabs': {
      get: op('Channels', 'Danh sách sheet (tab) của 1 kênh', { parameters: [p('channel', 'facebook|shopee|tiktok|web')] }),
    },
    '/api/data/channel/{channel}/tabs/{gid}': {
      get: op('Channels', 'Dữ liệu thô 1 tab sheet', { parameters: [p('channel', 'Tên kênh'), p('gid', 'gid của tab')] }),
    },
    '/api/data/channel/{channel}/dashboard': {
      get: op('Channels', 'Dashboard kênh (web/shopee/tiktok/facebook)', { parameters: [p('channel', 'Tên kênh')] }),
    },

    // ── Telegram ──
    '/api/erp/report/trigger': { post: op('Telegram', 'Gửi báo cáo Telegram thủ công') },
    '/api/erp/test/telegram': { post: op('Telegram', 'Test gửi tin Telegram') },
  },
};

export type OpenApiSpec = typeof openapiSpec;
