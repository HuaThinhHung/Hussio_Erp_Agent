# HUSSIO ERP AI Agent — Project Context

## Tổng quan
AI Agent quản lý **kho hải ngoại** cho **HUSSIO** (thương hiệu thời trang nam công sở Việt Nam). Ba trụ cột:
1. **Lấy toàn bộ dữ liệu kho Q-ERP** (800best / QianYi Glink WMS) qua API.
2. **AI agent phân tích** dữ liệu kho bằng Claude (Tool Use / Function Calling).
3. **Thông báo Telegram** tự động (báo cáo, cảnh báo tồn kho, nhắc đơn).

**Tech stack:**
- Backend: Express.js + TypeScript, port **3001** (cố định)
- Frontend: Next.js 14 + TypeScript + Tailwind CSS, port **3000** (cố định)
- AI: Claude Sonnet 4.6 via Anthropic SDK (Tool Use / Function Calling)
- WMS: 800best / QianYi Glink Overseas Warehouse API
- Notifications: Telegram Bot API (long-polling + cron báo cáo)
- Queue: Redis + Bull

> **Giao diện**: theo Brand Guideline HUSSIO — navy `#1B2A41` (xanh đen như logo) trên nền sáng kem/trắng, typography Playfair Display + Inter + JetBrains Mono, tối giản, không glow, bo góc nhỏ.

## Cấu trúc thư mục
```
hussio-erp-agent/
├── backend/
│   ├── .env                        ← credentials (không commit)
│   ├── src/
│   │   ├── server.ts               ← Express app entry point (CORS cho mọi localhost dev)
│   │   ├── lib/
│   │   │   ├── erpClient.ts        ← Glink WMS API client (sign = MD5(bizData+partnerKey))
│   │   │   ├── telegramBot.ts      ← Telegram bot polling + báo cáo Q-ERP trực tiếp
│   │   │   └── logger.ts           ← Winston logger
│   │   ├── tools/erpTools.ts       ← 12 Claude tool definitions + executeTool()
│   │   ├── services/agentService.ts ← runAgent() + runAgentStream() agentic loop
│   │   ├── routes/
│   │   │   ├── chat.ts             ← POST /api/chat, /api/chat/stream
│   │   │   └── erp.ts              ← GET/POST /api/erp/* (inventory, orders, inbound, summary...)
│   │   ├── jobs/scheduler.ts       ← node-cron: 8AM báo cáo Q-ERP, 4h low stock, 9AM/2PM orders
│   │   └── types/index.ts          ← TypeScript types (Glink WMS)
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── .env.local                  ← NEXT_PUBLIC_BACKEND_URL=http://localhost:3001
│   ├── postcss.config.js           ← BẮT BUỘC để Tailwind chạy
│   ├── tailwind.config.ts          ← design tokens navy/cream
│   └── src/
│       ├── app/
│       │   ├── page.tsx            ← Workspace hợp nhất (sidebar + chat + tabs)
│       │   ├── layout.tsx          ← Root layout + fonts
│       │   └── globals.css         ← Base + utility classes brand (light/navy)
│       ├── components/
│       │   ├── chat/               ← ChatMessage, ChatInput
│       │   ├── dashboard/          ← DashboardTab, InventoryTab, OrdersTab, InboundTab
│       │   └── ui/Sidebar.tsx      ← Sidebar navy
│       ├── hooks/useChat.ts        ← Chat state + friendly error mapping
│       ├── lib/api.ts              ← API functions gọi backend Q-ERP
│       └── types/index.ts          ← Frontend TypeScript types
├── start.bat   ← Windows: khởi động cả 2 server + mở browser
├── stop.bat    ← Windows: tắt cả 2 server
└── SETUP_GUIDE.md ← Hướng dẫn lấy credentials
```

## Glink WMS API — Cách hoạt động
- **Endpoint (API gateway):** đặt ở host **800best** — cấu hình qua `QERP_API_URL`.
  - Test (đã xác nhận chạy): `http://kytest.800best.com/gateway/api/glink`
  - Prod: lấy URL chính thức từ 800best (kèm partnerKey/customerCode)
  - ⚠️ `asia.qianyierp.com` là **web portal** (trả HTML/404), KHÔNG phải API.
- **Method:** POST multipart/form-data
- **Fields:** `serviceType`, `bizData` (JSON string), `partnerId` (GLINK), `sign`
- **Signature:** `sign = MD5(bizData + partnerKey)`
- **Response:** `{ success, code, message, data }`

### 12 Claude Tools (trong erpTools.ts)
| Tool | serviceType | Mô tả |
|------|-------------|-------|
| `get_inventory` | GLINK_QUERY_STOCK_DETAIL_NOTIFY ✅ | Tồn kho |
| `get_low_stock_alert` | (client-side filter) | SKU sắp hết |
| `get_outbound_orders` | GLINK_BATCH_QUERY_ORDER_NOTIFY 🔍 | Đơn xuất kho |
| `get_unshipped_orders` | GLINK_BATCH_QUERY_ORDER_NOTIFY 🔍 | Đơn WAIT_SHIP |
| `get_order_detail` | GLINK_QUERY_ORDER_NOTIFY 🔍 | Chi tiết đơn |
| `create_outbound_order` | GLINK_CREATE_ORDER_NOTIFY ✅ | Tạo đơn xuất |
| `cancel_order` | GLINK_CANCEL_ORDER_NOTIFY 🔍 | Hủy đơn |
| `get_inbound_orders` | GLINK_BATCH_QUERY_ASN_NOTIFY ✅ | Đơn nhập kho |
| `create_inbound_order` | GLINK_CREATE_ASN_NOTIFY 🔍 | Tạo ASN |
| `get_products` | GLINK_QUERY_PRODUCT_NOTIFY 🔍 | Tìm sản phẩm |
| `get_warehouses` | GLINK_QUERY_WAREHOUSE_NOTIFY 🔍 | Danh sách kho |
| `get_carriers` | GLINK_QUERY_CARRIER_NOTIFY ✅ | Danh sách carrier |

> ✅ = serviceType đã xác nhận từ docs | 🔍 = inferred từ naming pattern

## Backend API Endpoints
```
GET    /health
GET    /api/status                    ← trạng thái cấu hình Claude / Q-ERP / Telegram
POST   /api/chat                      ← non-streaming chat
POST   /api/chat/stream               ← SSE streaming
GET    /api/erp/inventory             ← ?productCode=&warehouseCode=
GET    /api/erp/inventory/lowstock    ← ?threshold=10
GET    /api/erp/inventory/location    ← location stock
GET    /api/erp/inventory/log         ← stock history log
GET    /api/erp/orders                ← ?orderStatus=WAIT_SHIP
GET    /api/erp/orders/unshipped
GET    /api/erp/orders/:orderNumber
POST   /api/erp/orders                ← create outbound order
DELETE /api/erp/orders/:orderNumber   ← cancel order
GET    /api/erp/inbound               ← ?asnStatus=CREATED
POST   /api/erp/inbound               ← create ASN
DELETE /api/erp/inbound/:asnNumber
GET    /api/erp/products
GET    /api/erp/warehouses
GET    /api/erp/carriers
GET    /api/erp/summary               ← tổng hợp dashboard Q-ERP
GET    /api/erp/test-connection       ← test kết nối Glink thực tế
POST   /api/erp/report/trigger        ← gửi báo cáo Telegram thủ công
POST   /api/erp/test/telegram         ← test gửi tin Telegram
```

## Environment Variables (backend/.env)
```
ANTHROPIC_API_KEY       ← Claude API key
CLAUDE_MODEL            ← claude-sonnet-4-6
QERP_API_URL            ← URL gateway Glink (test: http://kytest.800best.com/gateway/api/glink)
QERP_BASE_URL           ← asia.qianyierp.com (chỉ tham chiếu — là web portal, KHÔNG phải API)
QERP_PARTNER_ID         ← GLINK
QERP_PARTNER_KEY        ← bí mật từ 800best
QERP_CUSTOMER_CODE      ← mã khách hàng QianYi
TELEGRAM_BOT_TOKEN      ← bot token
TELEGRAM_CHAT_ID        ← chat ID nhận thông báo
REDIS_URL               ← redis://localhost:6379
FRONTEND_URL            ← http://localhost:3000
```

## Cron Jobs (scheduler.ts) — thông báo Telegram tự động
| Thời gian | Job |
|-----------|-----|
| 08:00 hàng ngày | Báo cáo Q-ERP tổng hợp (tồn kho + đơn chờ xuất + SKU thấp) |
| Mỗi 4 tiếng | Cảnh báo tồn kho thấp (≤15 cái) |
| 09:00 & 14:00 | Nhắc đơn chưa xuất kho |
| Thứ 2 08:30 | Tóm tắt tuần |

## Telegram Bot (telegramBot.ts)
- Long-polling nhận tin nhắn → đưa vào `runAgent()` (Claude phân tích Q-ERP) → trả lời.
- Lệnh: `/start` (hướng dẫn), `/report` (báo cáo nhanh, KHÔNG cần Claude API), `/clear` (xoá lịch sử).
- `sendDirectReport()` build báo cáo Q-ERP thuần (không cần AI) — dùng cho cron + nút trigger trên dashboard.

## Cách chạy
```bash
# Terminal 1 — Backend (port 3001)
cd backend && npm run dev

# Terminal 2 — Frontend (port 3000)
cd frontend && npm run dev

# Hoặc: double-click start.bat (Windows)
```

## Conventions
- Tất cả response tiếng Việt
- Field names Glink: `productCode` (không phải `sku`), `orderNumber` (không phải `orderId`)
- Tồn kho: `availableQty` | `frozenQty` | `onwayQty` | `totalQty`
- Order status: `WAIT_SHIP` | `SHIPPED` | `COMPLETED` | `CANCELLED`
- ASN status: `CREATED` | `RECEIVED` | `COMPLETED` | `CANCELLED`
- Số tiền format: `1,500,000đ`
- Kho chính HUSSIO: `HUSSIO_01`
