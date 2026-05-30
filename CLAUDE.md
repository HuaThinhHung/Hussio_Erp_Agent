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

| Tool                    | serviceType                        | Mô tả             |
| ----------------------- | ---------------------------------- | ----------------- |
| `get_inventory`         | GLINK_QUERY_STOCK_DETAIL_NOTIFY ✅ | Tồn kho           |
| `get_low_stock_alert`   | (client-side filter)               | SKU sắp hết       |
| `get_outbound_orders`   | GLINK_BATCH_QUERY_ORDER_NOTIFY 🔍  | Đơn xuất kho      |
| `get_unshipped_orders`  | GLINK_BATCH_QUERY_ORDER_NOTIFY 🔍  | Đơn WAIT_SHIP     |
| `get_order_detail`      | GLINK_QUERY_ORDER_NOTIFY 🔍        | Chi tiết đơn      |
| `create_outbound_order` | GLINK_CREATE_ORDER_NOTIFY ✅       | Tạo đơn xuất      |
| `cancel_order`          | GLINK_CANCEL_ORDER_NOTIFY 🔍       | Hủy đơn           |
| `get_inbound_orders`    | GLINK_BATCH_QUERY_ASN_NOTIFY ✅    | Đơn nhập kho      |
| `create_inbound_order`  | GLINK_CREATE_ASN_NOTIFY 🔍         | Tạo ASN           |
| `get_products`          | GLINK_QUERY_PRODUCT_NOTIFY 🔍      | Tìm sản phẩm      |
| `get_warehouses`        | GLINK_QUERY_WAREHOUSE_NOTIFY 🔍    | Danh sách kho     |
| `get_carriers`          | GLINK_QUERY_CARRIER_NOTIFY ✅      | Danh sách carrier |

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

| Thời gian       | Job                                                        |
| --------------- | ---------------------------------------------------------- |
| 08:00 hàng ngày | Báo cáo Q-ERP tổng hợp (tồn kho + đơn chờ xuất + SKU thấp) |
| Mỗi 4 tiếng     | Cảnh báo tồn kho thấp (≤15 cái)                            |
| 09:00 & 14:00   | Nhắc đơn chưa xuất kho                                     |
| Thứ 2 08:30     | Tóm tắt tuần                                               |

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

# HUSSIO AI OPERATIONS CENTER

## Strategic Roadmap 2026

---

# Project Vision

HUSSIO AI Operations Center là trung tâm điều hành doanh nghiệp sử dụng AI để phân tích dữ liệu từ:

- Q-ERP Warehouse
- Google Sheets
- Telegram
- Claude AI
- Dữ liệu vận hành nội bộ

Mục tiêu không phải tạo dashboard.

Mục tiêu là tạo ra một AI COO (Chief Operating Officer) hỗ trợ Ban Giám Đốc đưa ra quyết định mỗi ngày.

---

# Current Reality

Q-ERP không cấp API miễn phí.

Chi phí API chính thức khoảng 40 triệu VNĐ/năm.

Giải pháp hiện tại:

- Claude Code Pro
- Chrome Automation
- Playwright
- OCR
- Screenshot Intelligence
- Daily Data Snapshot

Hệ thống sẽ tự động đăng nhập Q-ERP mỗi sáng.

AI sẽ:

- Chụp màn hình
- Quét dữ liệu
- Trích xuất dữ liệu
- Chuẩn hóa dữ liệu
- Lưu snapshot

Không phụ thuộc API chính thức.

---

# MASTER DATA SOURCES

## Source 1 — Q-ERP

Thu thập toàn bộ:

### Inventory

- SKU
- Product Name
- Stock Quantity
- Warehouse
- Inventory Value

### Outbound

- Orders
- Pending Orders
- Cancelled Orders
- Shipping Performance

### Inbound

- ASN
- Receiving Status
- Delayed ASN

### Warehouse

- Warehouse Capacity
- Utilization
- Inventory Movement

---

## Source 2 — Google Sheets

Thu thập:

### Revenue

- Daily Revenue
- Monthly Revenue
- Revenue By Channel

### Marketing

- Facebook Ads
- TikTok Ads
- Google Ads

### Operations

- Payroll
- Rent
- Logistics
- Software Costs

### Business Metrics

- ROAS
- Profit Margin
- CAC
- AOV
- Conversion Rate

---

## Source 3 — Internal Reports

- Manual Reports
- Excel Files
- Business Notes
- Planning Documents

---

# DAILY DATA PIPELINE

05:00 AM

AI Agent tự động:

1. Mở Chrome
2. Đăng nhập Q-ERP
3. Chụp toàn bộ dữ liệu quan trọng
4. OCR dữ liệu
5. Chuẩn hóa dữ liệu
6. Lưu JSON Snapshot
7. Lưu Database
8. So sánh với ngày hôm trước

---

# AI AGENT ECOSYSTEM

## Executive Agent

Vai trò:

CEO Assistant

Nhiệm vụ:

- Tóm tắt doanh nghiệp
- Phát hiện vấn đề
- Đề xuất hành động

Ví dụ:

"Doanh thu giảm 12% tuần này"

"SKU HUNI đang tăng trưởng mạnh"

"Nên nhập thêm 300 sản phẩm"

---

## Inventory Agent

Theo dõi kho.

Phân tích:

- SKU sắp hết hàng
- SKU tồn kho thấp
- SKU tồn kho cao
- SKU bán chậm

Đề xuất:

BUY
HOLD
LIQUIDATE

---

## Purchasing Agent

AI quyết định nhập hàng.

Dựa trên:

- Tồn kho
- Tốc độ bán
- Mùa vụ
- Doanh thu

Kết quả:

Mỗi SKU sẽ có:

BUY
HOLD
REDUCE
STOP

---

## Revenue Agent

Theo dõi doanh thu.

Phân tích:

- Doanh thu theo ngày
- Doanh thu theo tháng
- Xu hướng tăng trưởng

---

## Marketing Agent

Phân tích:

- ROAS
- CPA
- CAC
- Ad Performance

Đề xuất:

- Tăng ngân sách
- Giảm ngân sách
- Tắt chiến dịch

---

## Operations Agent

Theo dõi:

- Chi phí
- Nhân sự
- Logistics
- Hiệu suất vận hành

---

## Growth Agent

Nhiệm vụ:

Tìm cơ hội tăng trưởng.

Ví dụ:

- Danh mục sản phẩm mới
- Chương trình khuyến mãi
- Kênh bán hàng mới
- Ý tưởng nội dung

---

# EXECUTIVE DASHBOARD

## Overview

Hiển thị:

- Revenue
- Profit
- Inventory
- Orders
- ASN
- Growth

---

## AI Insights

Mỗi ngày:

AI tự viết báo cáo.

Không hiển thị số liệu khô.

Hiển thị kết luận.

Ví dụ:

"Doanh thu tăng 18%"

"Kho còn đủ hàng trong 42 ngày"

"Nên nhập thêm dòng sơ mi HUNI"

---

## Purchasing Advisor

Bảng đề xuất nhập hàng.

Columns:

- SKU
- Stock
- Sales Velocity
- Forecast Days Left
- Recommendation

Actions:

BUY
HOLD
LIQUIDATE

---

# TELEGRAM COMMAND CENTER

Morning Report

08:00 AM

Tự động gửi:

- Doanh thu
- Tồn kho
- SKU sắp hết
- SKU bán tốt
- SKU tồn lâu

---

Alert Engine

Cảnh báo ngay khi:

- Hết hàng
- Đơn tồn đọng
- ASN quá hạn
- Doanh thu giảm mạnh
- Ads hoạt động kém

---

# FUTURE PHASES

## Phase 1

Data Collection Layer

Q-ERP + Sheets + Snapshot

## Phase 2

AI Analysis Layer

Multi-Agent System

## Phase 3

Decision Support Layer

Recommendations

Forecast

Planning

## Phase 4

Autonomous Business Assistant

AI chủ động:

- Phát hiện vấn đề
- Đề xuất giải pháp
- Gửi cảnh báo
- Viết báo cáo

---

# SUCCESS METRIC

Mục tiêu cuối cùng:

Ban Giám Đốc không cần mở Q-ERP.

Không cần mở Google Sheets.

Chỉ cần mở Dashboard hoặc Telegram.

AI sẽ tự tổng hợp:

- Điều gì đang xảy ra
- Điều gì cần chú ý
- Điều gì cần hành động

Mỗi ngày.

Tôi muốn làm kế hoạch để nâng cấp project này hoàn chỉnh , hiện tại q-erp ko cấp api tốn 40tr mua nên tôi đã làm ra cách dùng gói claude code pro truy cập chrome quét chụp ảnh lưu dữ liệu mỗi sáng kho q-erp , còn về api claude làm AI Agent tôi sẽ mua 5 đô claude console Về phần dự án tôi muốn nâng cấp như sao , website này sẽ lấy toàn bộ thông tin của kho q-erp mỗi sáng chụp scan quét claude pro Phần AI Agent tôi muốn nó nhìn các thông số kho - google sheet về Doanh thu Chi phi Vận hành Nội Dùng Phân Tích Ý Tưởng Trong kho q-erp với google sheet nhiều dữ liệu lắm , tôi ko nắm hết do tôi là dev lõ vibe coding nhưng tôi sẽ xây ra để sếp sử dụng vài nhân viên Bạn lên kế hoạch gà sót lấy đủ thông tin kho q-erp cả google sheet gà tất cả lấy hết cả về trang api của bên kho q-erp cấp Giờ thì add thêm vài model AI Agent giúp mình tóm tắt nội dung - phân tích - ý tưởng - đưa ra quyết định Trong kho hàng quá nhập xuất doanh thu kho tồn này nọ giúp đưa tôi ra kế hoạch hàng cần nhập và không , những món bán được nên nhập thêm , đưa ra ý tưởng phát triển doanh thu các thứ , tháng nào tăng tưởng chậm cần ưu tiên hơn , nhiều thứ quá dev lõ không biết miêu tả sao cho đúng bạn cứ tự lên kế hoạch và làm giúp tôi Giờ thì plan kế hoạch vào file md đi để thêm ý tưởng hãy quét lại tổng folder , giúp tổng ra file md nào đó đi

# Implementation Plan — HUSSIO ERP AI Agent BI Upgrade

## Executive Summary & Background

Since official Q-ERP (Glink WMS) APIs are highly expensive (40M VND), this plan solidifies the cost-effective alternative:

1. **Daily Morning Scraping Pipeline**: An automated Chromium scraper (Playwright) logs in every morning, captures WMS stock levels, pulls recent shipment orders, and stores snapshots.
2. **Google Sheets Financial Sync**: Real-time read-only sync of financial parameters (Revenue, operational costs, marketing data, and media content).
3. **Multi-Agent Reasoning (Claude Console API)**: Employs a tiered agent system using Claude 3.5 Sonnet to digest inventory velocity, calculate margins, and output exact purchasing recommendations (buy/hold), slow-growth month priorities, and revenue expansion strategies.

This upgrade is tailored for executive decision-makers (your boss) and key operational staff, turning raw data into clear, human-readable operational guidelines.

---

## User Review Required

> [!IMPORTANT]
> **1. Scraping Session Maintenance (MFA & Cookies)**
> Since Q-ERP requires periodic login credentials, we will implement an automatic session validation system. If cookies expire, a Telegram alert will immediately prompt the developer to run `npm run qerp:login` once to renew the Chromium state.
>
> **2. Claude API Budget Control**
> Using a $5 Claude Console credit requires careful token size management. We will implement smart summaries of inventory (compressing 1000s of rows into high-priority outlier lists) so that Claude prompts are highly compact and cost-efficient.
>
> **3. Google Sheet Schema Dependencies**
> To extract Revenue, Cost, Operations, and Media Content successfully, the Google Sheet must maintain consistent column offsets. We will build a flexible parser with robust fallback mechanisms to handle layout drift.

---

## Proposed Architectural Changes

```mermaid
graph TD
    subgraph DATA_INBOUND ["Data Pipeline"]
        Playwright["Playwright Scraper (Every Morning)"]
        GSheets["Google Sheets Parser (Live Csv)"]
    end

    subgraph DATA_STORAGE ["Storage & Cache"]
        Snapshots["Daily JSON Snapshots"]
        Cache["Redis Inventory Cache"]
    end

    subgraph INTELLIGENCE_AGENT ["Multi-Agent Reasoning Core (Claude API)"]
        Summarizer["Summarizer Agent"]
        Analyst["Financial & Operations Analyst"]
        Strategist["Growth & Content Strategist"]
        Decision["Purchasing Decision Maker"]
    end

    subgraph PRESENTATION ["User Presentation"]
        BI_Dash["Next.js BI Dashboard (P&L, Actions)"]
        Telegram_Feed["Telegram Executive Feed"]
        Chat_Advisor["Interactive Advisor Chat"]
    end

    Playwright --> |Run 5:00 AM| Snapshots
    GSheets --> |On Demand Cache| Cache
    Snapshots --> Cache

    Cache --> Summarizer
    Summarizer --> |Staged Context| Analyst
    Analyst --> |Operational KPIs| Strategist
    Strategist --> |Draft Plans| Decision
    Decision --> |Approved Decisions| PRESENTATION
```

---

## Proposed Changes by Component

### 1. Data Pipeline Upgrade (Q-ERP Scraper & Google Sheets)

#### [MODIFY] [qerpScraper.ts](file:///d:/Du_An/hussio-erp-agent/backend/src/lib/qerpScraper.ts)

- Refactor scraper to run headlessly using Playwright.
- Automate daily schedule (cron job at 5:00 AM) to crawl Q-ERP dashboard.
- Capture key HTML elements: Total active SKU counts, outbound fulfillment speeds, active warehouse capacities, and pending packages.
- Save structured JSON snapshots labeled by date (e.g. `backend/data/snapshots/qerp-2026-05-30.json`).

#### [MODIFY] [sheetClient.ts](file:///d:/Du_An/hussio-erp-agent/backend/src/lib/sheetClient.ts)

- Expand Sheets CSV parser to extract:
  - **Revenue tab**: Channel sales (Facebook, Shopee, TikTok, Web) + daily velocity.
  - **Cost tab**: Logistics, packaging, returns, and inventory acquisition costs.
  - **Operations tab**: Employee work hours, warehouse rental cost, and packing materials expenses.
  - **Content / Media tab**: Ad-spend metrics, content viral ratings, and media marketing campaigns.

---

### 2. Multi-Model AI Agent System (Intelligence Layer)

#### [NEW] [multiAgentService.ts](file:///d:/Du_An/hussio-erp-agent/backend/src/services/multiAgentService.ts)

Implement a tiered agent model with specialized prompts:

1.  **Summarizer Agent (Claude 3.5 Haiku / Sonnet)**: Digests bulk WMS and Google Sheets raw datasets, extracting outliers (e.g., SKUs with zero sales in 30 days, items that suddenly spiked by 300%).
2.  **Financial & Operations Analyst Agent**: Computes gross margins, SKU turnover times (inventory holding days), logistics-to-revenue ratios, and channels with dropping performance.
3.  **Growth & Content Strategist Agent**: Compares ad spend to revenue growth. Suggests marketing pivots (e.g., "SKU Shirt-449 is selling fast but has 0 ad videos; allocate TikTok content to it").
4.  **Purchasing Decision Maker Agent**: Formulates final purchasing orders. Outputs a structured JSON recommendation list:
    ```json
    [
      {
        "sku": "SOM-449-L",
        "action": "BUY",
        "quantity": 150,
        "reason": "High velocity (12 units/day), margin 62%, safety stock depleted in 4 days."
      },
      {
        "sku": "QUAN-A12",
        "action": "HOLD",
        "quantity": 0,
        "reason": "High holding cost, sales velocity dropped by 40% over Shopee."
      }
    ]
    ```

#### [NEW] [advisorTools.ts](file:///d:/Du_An/hussio-erp-agent/backend/src/tools/advisorTools.ts)

Create new Claude Tools to expose these financial/operational datasets to the AI Agent during active chat:

- `get_financial_pl`: Retrieves calculated profit-and-loss reports for active months.
- `get_marketing_content_metrics`: Fetches ad cost vs channel revenue metrics.
- `get_purchase_advisory`: Fetches automated restock/hold lists for all active SKUs.

---

### 3. Frontend Upgrades (Next.js 14 Web UI)

#### [NEW] [AdvisorTab.tsx](file:///d:/Du_An/hussio-erp-agent/frontend/src/components/dashboard/AdvisorTab.tsx)

Build a premium, executive-focused dashboard page with rich aesthetics (navy/emerald tones, smooth micro-animations):

- **KPI Scorecards**: Monthly Profit Margin %, Total Operational Expenses, Ad Spend Efficiency (ROAS), and Stock Turnover Ratio.
- **Purchasing Advice Table**:
  - Interactive grid showing SKUs, current stock, monthly sales velocity, unit cost, and AI Action badges (`[PRIORITY BUY]`, `[HOLD]`, `[LIQUIDATE]`).
  - "Generate ASN Draft" button: Instantly converts prioritized "BUY" items into WMS Advanced Shipping Notices.
- **Financial Chart Grid**: Recharts visual graphs displaying Monthly Targets vs Realtime revenue by channels.
- **Growth Advisor Sidebar**: Collapsible panel with bulleted strategical ideas refreshed daily (e.g. priority products, slow-growth month alerts).

---

## Verification Plan

### Automated Tests

1.  **Scraper Session Validation**:
    - Test command to verify Playwright login state: `npm run qerp:login`.
    - Assert that `qerp-auth.json` cookie file is successfully populated.
2.  **Sheets Parser Integrity**:
    - Run test suite on `sheetClient.ts` to assert that mock HTML/CSV strings containing typical HUSSIO revenue templates are parsed with 100% mathematical accuracy.
3.  **Agent Decision JSON Schema Verification**:
    - Pass mock inventory lists to the AI Agent service and validate that the output strictly conforms to the purchasing recommendation JSON schema.

### Manual Verification

1.  **Daily Scraper Simulation**:
    - Run manual scraper trigger command `npm run qerp:scrape` and verify that a structured snapshot is properly generated in `backend/data/snapshots/`.
2.  **Dashboard Visual Integrity Check**:
    - Open Next.js app in the browser (`http://localhost:3000`), navigate to the new **Advisor Tab**, and confirm smooth render transitions and responsive layout across desktop and mobile views.
