# HUSSIO ERP AI Agent — Project Context

> 🔁 **Làm việc trên máy khác / đồng bộ 2 máy?** Đọc [DONG-BO-2-MAY.md](./DONG-BO-2-MAY.md) — tóm tắt hiện trạng, cách lấy `.env` (zip/Drive), và ràng buộc cần giữ.

## Tổng quan

Trung tâm điều hành (AI COO) cho **HUSSIO** — thương hiệu thời trang nam công sở Việt Nam.
Mục tiêu: Ban Giám Đốc & nhân viên **không cần mở Q-ERP hay Google Sheet** — chỉ cần mở Dashboard hoặc Telegram là biết: _điều gì đang xảy ra · cần chú ý gì · nên hành động gì_.

Ba trụ cột:

1. **Thu thập dữ liệu kho Q-ERP** — quét (scrape) tự động mỗi sáng, lưu snapshot JSON theo ngày.
2. **Đọc doanh thu/chi phí từ Google Sheet** (read-only) theo từng kênh bán.
3. **AI phân tích + Telegram** — Claude tóm tắt, gợi ý nhập/xả hàng, ý tưởng tăng trưởng; báo cáo & cảnh báo tự động qua Telegram.

> **Vì sao không dùng API Q-ERP?** API chính thức của QianYi/Glink tốn ~40 triệu/năm. Thay vào đó hệ thống **đăng nhập + quét portal bằng Playwright** (Chromium giữ phiên đăng nhập trên máy văn phòng luôn mở). Không phụ thuộc API trả phí.

## Tech stack

- **Backend:** Express.js + TypeScript, port **3001** (cố định)
- **Frontend:** Next.js 14 (App Router) + TypeScript + Tailwind CSS, port **3000** (cố định)
- **AI:** Đa provider qua `services/llmProvider.ts` — `AI_PROVIDER=gemini` (mặc định, MIỄN PHÍ) hoặc `claude` (cần credit). Gemini dùng `GEMINI_MODEL` (mặc định `gemini-2.5-flash`); Claude dùng `CLAUDE_MODEL` (mặc định `claude-sonnet-4-6`). Tool Use chỉ Claude; Gemini nhồi sẵn context.
- **Scrape kho:** Playwright (`launchPersistentContext`, Chrome thật — QianYi chặn headless)
- **Doanh thu:** Google Sheet gviz CSV (read-only)
- **Thông báo:** Telegram Bot API (long-polling + cron)

> **Giao diện:** Brand Guideline HUSSIO — navy `#1B2A41` trên nền kem/trắng, font Inter, tối giản, bo góc nhỏ, không glow.

## Cấu trúc thư mục (as-built)

```
hussio-erp-agent/
├── backend/
│   ├── .env                          ← credentials (gitignored)
│   ├── data/snapshots/YYYY-MM-DD.json← snapshot tồn kho + doanh thu theo ngày
│   ├── src/
│   │   ├── server.ts                 ← Express entry (CORS dev, đăng nhập tài khoản admin/ceo + token phiên)
│   │   ├── lib/
│   │   │   ├── qerpScraper.ts         ← Playwright scrape tồn kho + phân loại hot/new/slow/low + vốn đọng
│   │   │   ├── qerpModuleScraper.ts    ← KHUNG đa-module: interceptEndpoints() + scrapePaginated() (tái dùng login/profile)
│   │   │   ├── qerpConsoleScraper.ts   ← Phase 2: quét tổng quan KD từ console/* → BusinessOverview
│   │   │   ├── qerpLock.ts             ← Khoá DÙNG CHUNG: chống mở 2 Chrome profile đồng thời (cron vs route)
│   │   │   ├── categoryClassifier.ts   ← Suy nhóm hàng (sơ mi/quần/polo…) từ productName (category Q-ERP rỗng)
│   │   │   ├── sheetClient.ts         ← Đọc Google Sheet: doanh thu, P&L, xu hướng tháng (YoY 2025)
│   │   │   ├── telegramBot.ts         ← Bot polling + báo cáo trực tiếp (đa chat)
│   │   │   └── logger.ts              ← Winston logger
│   │   ├── tools/dataTools.ts         ← 7 Claude tool đọc DỮ LIỆU THẬT (console + bất thường + xu hướng + snapshot + sheet + advisor)
│   │   ├── services/
│   │   │   ├── strategyBrain.ts        ← "SKILL" kiến thức ngành + khung tư duy 4 bước + kỷ luật chẩn đoán/dự báo/what-if
│   │   │   ├── agentService.ts        ← runAgent() + runAgentStream() — vòng lặp tool-use (dùng strategyBrain)
│   │   │   ├── analysisService.ts     ← AI COO viết phân tích/khuyến nghị (1 lần gọi, ngữ cảnh thật + strategyBrain)
│   │   │   ├── advisorService.ts      ← Gợi ý nhập/xả bằng CÔNG THỨC (không cần AI credit)
│   │   │   ├── historyService.ts       ← Phase 7: chuỗi thời gian + delta SKU từ lịch sử snapshot (nền dự báo/bất thường)
│   │   │   ├── anomalyService.ts       ← Phase 7: phát hiện bất thường z-score (KPI + SKU) bằng công thức
│   │   │   ├── brainService.ts         ← Phase 7: BỘ NÃO AI — chẩn đoán cross-module + "hành động hôm nay" (LLM) → snapshot.brain
│   │   │   ├── dataHealthService.ts     ← Sức khỏe dữ liệu: tự bắt số liệu cũ/đứng/đứt + cảnh báo Telegram
│   │   │   ├── scenarioService.ts       ← Mô phỏng what-if nhập hàng (công thức) → tool simulate_purchase
│   │   │   ├── collectService.ts      ← collectAll(): scrape + đọc sheet → lưu snapshot
│   │   │   ├── storageService.ts      ← Đọc/ghi snapshot ngày (+ getLatest{Inventory,Business,Brain}Snapshot)
│   │   │   └── qerpLoginService.ts    ← Mở cửa sổ đăng nhập Q-ERP từ nút trên web (không cần terminal)
│   │   ├── controllers/chatController.ts ← /api/chat + /api/chat/stream (SSE)
│   │   ├── routes/
│   │   │   ├── chat.ts                ← POST /api/chat, /api/chat/stream
│   │   │   ├── data.ts                ← GET/POST /api/data/* (nguồn chính cho dashboard)
│   │   │   └── erp.ts                 ← chỉ còn 2 route Telegram (report/trigger, test/telegram)
│   │   ├── jobs/scheduler.ts          ← node-cron: 8h T2→T7 quét+cập nhật web+báo cáo, mỗi 4h cảnh báo sắp hết
│   │   ├── scripts/                   ← qerpLogin.ts (lưu phiên), qerpScrape.ts (quét thủ công)
│   │   └── types/index.ts             ← Type chung (Chat/Agent). Type kho chi tiết ở storageService.ts
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── .env.local                    ← NEXT_PUBLIC_BACKEND_URL (để trống → same-origin qua Next rewrites)
│   ├── next.config.mjs               ← rewrites /api → backend 3001 (1 link chạy đủ)
│   ├── postcss.config.js             ← BẮT BUỘC để Tailwind chạy
│   ├── tailwind.config.ts            ← design tokens navy/cream
│   └── src/
│       ├── app/page.tsx              ← Workspace hợp nhất (chat + 4 tab)
│       ├── app/layout.tsx · globals.css
│       ├── components/
│       │   ├── chat/                 ← ChatMessage, ChatInput
│       │   ├── dashboard/            ← DashboardTab, TrendSection (biểu đồ xu hướng kho — recharts), BusinessOverviewTab, AiBrainTab, AnalysisTab, AdvisorTab, InventoryTab, StrategyTab, ChannelReportTab — bảng lớn tự đổi sang THẺ trên mobile (md:hidden)
│       │   └── ui/                   ← Sidebar, AccessGate (màn đăng nhập), Logo
│       ├── hooks/useChat.ts          ← Chat state + map lỗi thân thiện
│       ├── lib/api.ts                ← Gọi backend (same-origin /api)
│       └── types/index.ts
├── start.bat / stop.bat              ← khởi động / tắt cả 2 server (Windows)
├── start-prod.bat                    ← chạy chế độ production (build + node)
├── deploy-online.bat / .cjs          ← đưa app ra internet (Cloudflare quick tunnel) + tự gửi link Telegram
└── HUONG-DAN.md (cài đặt·vận hành·triển khai) / cho-sep-xem-online.bat
```

## Pipeline dữ liệu

1. **Giờ hành chính CẢ TUẦN 08:00–20:00 (cron):** cứ mỗi 2h kiểm tra phiên Q-ERP còn hạn → `collectAll()` = scrape tồn kho (Playwright) + đọc doanh thu (Sheet) → lưu `data/snapshots/<ngày>.json` (website đọc snapshot này, **near-realtime**). Doanh thu Sheet còn được đọc lại mỗi 30 phút. Báo cáo Telegram gửi 4 mốc **8/12/16/20h**. Nếu phiên hết hạn → Telegram nhắc chạy `npm run qerp:login` (gạn trùng, không lặp).
2. **Snapshot tồn kho** gồm: SKU, tồn khả dụng/đang về, **tốc độ bán 30 ngày**, **số ngày bán còn lại**, **tuổi tồn kho**, **giá vốn**, **giá trị tồn (vốn đọng)**, và nhãn phân loại `hot | new | slow | low | normal`.
3. **Dashboard** đọc từ `/api/data/*` (snapshot + sheet) — **không** gọi API trả phí.

## AI Agent — 9 tool đọc dữ liệu THẬT (`tools/dataTools.ts`)

| Tool                     | Nguồn                       | Mô tả                                                                       |
| ------------------------ | --------------------------- | --------------------------------------------------------------------------- |
| `get_business_overview`  | Q-ERP console scrape        | Tổng quan KD realtime: doanh số hôm nay/cùng kỳ · lãi gộp · ads/ROAS · top shop · tồn đọng |
| `detect_anomalies`       | lịch sử snapshot (z-score)  | Bất thường: vốn đọng tăng vọt · SKU sắp cháy · doanh thu/ngày tụt · mã mới ế |
| `get_history_trend`      | lịch sử snapshot            | Xu hướng KPI kho + doanh thu theo NGÀY (tăng/giảm theo thời gian)            |
| `get_inventory_overview` | snapshot scrape             | Tổng quan kho + top: bán chạy / cần nhập gấp / vốn đọng / hàng mới (rút gọn) |
| `get_sku_stock`          | snapshot scrape             | Tra cứu tồn theo mã/tên (khớp 1 phần) + tổng gộp biến thể                    |
| `get_purchase_advisory`  | advisorService (công thức)  | Khuyến nghị BUY/LIQUIDATE + KPI vòng quay kho, vốn đọng                      |
| `get_revenue_pl`         | Google Sheet                | Doanh thu theo kênh + lời/lỗ tạm tính + xu hướng nhiều tháng (YoY 2025)      |
| `simulate_purchase`      | snapshot + công thức        | Mô phỏng what-if nhập hàng: kịp trước cháy hàng? · vốn cần · trữ đủ mấy ngày |
| `get_channel_dashboard`  | Google Sheet kênh           | Số 1 kênh (web/shopee/tiktok/facebook) tháng này: mục tiêu vs thực + chỉ số riêng |

> Tool trả về **gọn** (KPI + top-list) để prompt Claude rẻ token. Chat web (`/api/chat`) và Telegram (`@bot <câu hỏi>`) đều dùng chung `agentService`.

## Backend API Endpoints

```
GET    /health
GET    /api/docs                      ← Swagger UI (interactive API) · /api/openapi.json (spec thô) — công khai
GET    /api/status                    ← cờ cấu hình Claude / Q-ERP / Telegram (không cần auth)
GET    /api/auth/check                ← kiểm tra mã truy cập (cổng web)
POST   /api/chat                      ← chat (Claude tool-use)
POST   /api/chat/stream               ← chat SSE streaming

GET    /api/data/latest               ← snapshot mới nhất (doanh thu + tồn kho + AI)
GET    /api/data/inventory-analysis   ← phân loại hàng (hot/new/slow/low + vốn đọng)
GET    /api/data/inventory-full       ← toàn bộ SKU (rút gọn) từ snapshot gần nhất
GET    /api/data/inventory-trend?days=60 ← xu hướng giá trị tồn / vốn đọng / sắp hết
GET    /api/data/business-overview    ← tổng quan KD (console/*): doanh số · lãi gộp · ads/ROAS · top shop
POST   /api/data/scrape-overview      ← quét tổng quan KD ngay (console/*)
GET    /api/data/business-overview-raw ← dữ liệu thô console/* (đọc file, theo yêu cầu)
GET    /api/data/health               ← sức khỏe dữ liệu (độ tươi · doanh thu đứng số · đứt quãng · console/brain)
GET    /api/data/simulate-purchase     ← mô phỏng what-if nhập hàng (?query=&qty=&leadDays=)
GET    /api/data/anomalies            ← bất thường so lịch sử (z-score, công thức)
GET    /api/data/brain                ← báo cáo Bộ não AI đã lưu (chẩn đoán + hành động)
POST   /api/data/brain                ← sinh báo cáo Bộ não AI (LLM) → lưu snapshot
GET    /api/data/purchase-advisory    ← gợi ý nhập/xả (công thức)
GET    /api/data/revenue              ← doanh thu LIVE từ Google Sheet
GET    /api/data/pl?month=5           ← lời/lỗ từng kênh
GET    /api/data/monthly-trend        ← xu hướng nhiều tháng + so cùng kỳ 2025
GET    /api/data/qerp-status          ← trạng thái phiên Q-ERP + lần quét gần nhất
POST   /api/data/qerp-login           ← mở cửa sổ đăng nhập Q-ERP (chạy nền trên máy chủ)
POST   /api/data/scrape               ← quét tồn kho ngay
POST   /api/data/collect              ← thu thập ngay (sheet + scrape) → lưu snapshot
POST   /api/data/analyze              ← Claude phân tích chiến lược → lưu snapshot.ai
POST   /api/data/sheet-webhook        ← Google Apps Script gọi khi Sheet đổi (đồng bộ tức thời)

POST   /api/erp/report/trigger        ← gửi báo cáo Telegram thủ công
POST   /api/erp/test/telegram         ← test gửi tin Telegram
```

## Cron Jobs (`scheduler.ts`)

> Khung giờ hành chính: **CẢ TUẦN (T2 → CN), 08:00–20:00** (giờ VN). Tách 2 "đồng hồ": cập nhật dữ liệu ngầm vs. báo cáo Telegram.

| Thời gian (giờ VN)        | Job                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| **Mỗi 2h** (8·10·12·14·16·18·20h) | Kiểm tra phiên Q-ERP → quét tồn kho + đọc doanh thu → lưu snapshot (cập nhật website ngầm). |
| **Mỗi 30 phút** (:15 & :45, 8–20h) | Đọc doanh thu Google Sheet (nhẹ) → cập nhật website ngầm.                            |
| **08:00 · 12:00 · 16:00 · 20:00** | Gửi báo cáo Telegram (morning / midday / afternoon / evening). 20h liệt kê đủ hàng sắp hết. |
| **Khi quét** (mỗi nhịp)   | Cảnh báo SKU mới nguy cấp (hết hàng / còn ≤3 ngày) — gạn trùng 1 lần/mã/ngày.                |
| **02:00 Chủ Nhật**        | Dọn snapshot cũ > 90 ngày.                                                                    |

> Cảnh báo phiên Q-ERP hết hạn & quét lỗi đều **gạn trùng** (chỉ báo 1 lần tới khi hồi phục). Có khoá `collecting` chống chồng nhịp quét.

## Telegram Bot (`telegramBot.ts`)

- Long-polling; tin nhắn (hoặc `@bot ...` trong nhóm) → `runAgent()` → trả lời.
- Đa chat: `TELEGRAM_CHAT_ID` nhận nhiều ID ngăn cách dấu phẩy (chat riêng + nhóm).
- Lệnh: `/start`, `/report` (báo cáo nhanh — KHÔNG cần Claude credit), `/ton <mã>` (tra tồn 1 SKU), `/id` (xem chat ID), `/clear` (xoá lịch sử).
- `sendDirectReport()` build báo cáo kho thuần (không cần AI) — dùng cho cron + nút trigger trên dashboard.

## Environment Variables (`backend/.env`)

```
# AI (đa provider — chọn qua AI_PROVIDER)
AI_PROVIDER                  ← gemini (mặc định, FREE) | claude (cần credit)
GEMINI_API_KEY               ← key MIỄN PHÍ tại aistudio.google.com (Get API key)
GEMINI_MODEL                 ← gemini-2.5-flash
ANTHROPIC_API_KEY            ← Claude API key (chỉ cần khi AI_PROVIDER=claude)
CLAUDE_MODEL                 ← claude-sonnet-4-6

# Telegram
TELEGRAM_BOT_TOKEN           ← bot token
TELEGRAM_CHAT_ID             ← ID nhận thông báo (nhiều ID: ngăn cách dấu phẩy)

# Q-ERP scrape (Playwright) — KHÔNG dùng API trả phí
QERP_PORTAL_URL              ← URL trang đăng nhập portal QianYi
QERP_INVENTORY_URL           ← URL trang tồn kho để quét
QERP_WAREHOUSE               ← mã kho (vd HUSSIO_01)
QERP_HEADLESS                ← false (QianYi chặn headless → chạy Chrome thật)
#   Phiên đăng nhập lưu ở Chromium persistent state (qerp:login 1 lần)

# Google Sheet doanh thu (read-only)
GOOGLE_SHEET_ID              ← ID file tổng hợp (Cha)
GOOGLE_SHEET_REVENUE_GID     ← gid tab doanh thu
GOOGLE_SHEET_MONTH_GIDS      ← map tháng→gid (chọn tab theo tháng hiện tại)
GOOGLE_SHEET_COST_GID        ← gid tab chi phí (cho P&L)
GOOGLE_SHEET_REVENUE_MONTH   ← (tuỳ chọn) cố định tháng doanh thu
SHEET_WEBHOOK_SECRET         ← token bảo vệ /api/data/sheet-webhook

# Gợi ý nhập hàng (advisorService — công thức)
ADVISOR_LEAD_TIME_DAYS · ADVISOR_SAFETY_DAYS · ADVISOR_TARGET_COVER_DAYS · ADVISOR_DEAD_AGE_DAYS

# App / server
PORT=3001 · FRONTEND_URL · LOG_LEVEL · NODE_ENV
# Đăng nhập web (2 tài khoản admin·ceo — lib/auth.ts)
AUTH_USERS=admin,ceo · AUTH_PASSWORD (mặc định hussio2026; để rỗng = tắt đăng nhập) · AUTH_PASSWORD_ADMIN/CEO (riêng từng người) · AUTH_SECRET (≥32 ký tự ngẫu nhiên ký token; trống → secret tạm/khởi động). APP_ACCESS_CODE đã bỏ.
```

> `QERP_PARTNER_KEY` / `QERP_CUSTOMER_CODE` / `QERP_BASE_URL` chỉ còn dùng cho **cờ trạng thái** ở `/api/status` (di sản thời API trả phí — hệ thống không còn gọi API Glink).

## Nguồn dữ liệu Google Sheet (mở rộng — Phase 4)

File tổng hợp **Cha** + 4 file con theo kênh (mục tiêu: quét đủ → đưa lên web realtime):

- **Tổng hợp (Cha):** `docs.google.com/spreadsheets/d/18HrC7Vc6t2TNyCHHoMph1JBxBy-xBg8I-_woB9Vzy18`
- **Shopee:** `.../d/1Ip6DKIluu8m88pVCYqAfv34LmFXPqC5DSxNWBJQATB8`
- **TikTok:** `.../d/1zDCt2_6P9XZgGZ_btiO552Iiyf0yUqIgjjBKPBsKQPQ`
- **Facebook:** `.../d/1e-974qmSDm6UiC5rVzdTO62S4Juvzsab`
- **Web:** `.../d/1q3ES1Jbq_-nXZVTgiM7KLSoeTq4WR_b5fvw8tXuwUVw`

> Hiện `sheetClient.ts` đọc file tổng hợp (doanh thu + chi phí). Việc đọc thêm 4 file con (GMV/ROI từng kênh) là hạng mục Phase 4.

## Cách chạy

```bash
# Terminal 1 — Backend (port 3001)
cd backend && npm run dev

# Terminal 2 — Frontend (port 3000)
cd frontend && npm run dev

# Đăng nhập Q-ERP 1 lần (lưu phiên Chromium) — hoặc bấm nút "Đăng nhập Q-ERP" trên web
cd backend && npm run qerp:login

# Hoặc Windows: double-click start.bat
```

## Conventions

- Tất cả response **tiếng Việt**.
- Field tồn kho: `availableQty` | `frozenQty` | `onwayQty` | `totalQty`; nhãn `tag`: `hot|new|slow|low|normal`.
- Tên mã sản phẩm: `productCode` (không phải `sku`).
- Số tiền format: `1,500,000đ`. Kho chính: `HUSSIO_01`.
- AI **chỉ nêu số khi đã gọi tool** và có dữ liệu thật; nếu chưa có snapshot → nói rõ cần quét, không bịa.
```
