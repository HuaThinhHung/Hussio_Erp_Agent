# HUSSIO ERP AI Agent

Trung tâm điều hành (AI COO) cho **HUSSIO** — thương hiệu thời trang nam công sở Việt Nam.
Hệ thống **quét kho Q-ERP mỗi sáng**, **đọc doanh thu từ Google Sheet**, rồi dùng **Claude AI** tóm tắt – phân tích – gợi ý nhập/xả hàng, và gửi **báo cáo Telegram** tự động.

> Mục tiêu: Ban Giám Đốc không cần mở Q-ERP hay Google Sheet — chỉ cần mở Dashboard hoặc Telegram là biết _điều gì đang xảy ra · cần chú ý gì · nên hành động gì_.

> 📘 Tài liệu kiến trúc đầy đủ (cấu trúc thư mục, endpoint, env, cron, tool AI): xem **[CLAUDE.md](./CLAUDE.md)**.
> 🛠 Hướng dẫn cài đặt · vận hành · triển khai tên miền · chuyển máy: xem **[HUONG-DAN.md](./HUONG-DAN.md)**.
> 🔁 Đồng bộ 2 máy + bàn giao cho Claude máy khác (code qua Git, `.env` qua zip/Drive): xem **[DONG-BO-2-MAY.md](./DONG-BO-2-MAY.md)**.

---

## Vì sao không dùng API Q-ERP?

API chính thức của QianYi/Glink tốn ~40 triệu/năm. Thay vào đó hệ thống **đăng nhập + quét portal bằng Playwright** (Chromium giữ phiên đăng nhập trên một máy văn phòng luôn mở), lưu snapshot JSON theo ngày. Không phụ thuộc API trả phí.

## Kiến trúc

```mermaid
graph TD
    subgraph SOURCES ["Nguồn dữ liệu"]
        Scraper["Playwright Scraper (Q-ERP portal)"]
        Sheets["Google Sheet (doanh thu, read-only)"]
    end
    subgraph BACKEND ["Backend — Express + TypeScript (3001)"]
        Collect["collectService → Snapshot JSON theo ngày"]
        Advisor["advisorService (gợi ý nhập/xả — công thức)"]
        Agent["Claude AI (Tool Use)"]
        Cron["node-cron (8h T2→T7 quét+báo cáo · 4h cảnh báo)"]
    end
    subgraph OUT ["Trình bày"]
        Dash["Next.js Dashboard (3000)"]
        TG["Telegram Bot"]
    end
    Scraper --> Collect
    Sheets --> Collect
    Collect --> Advisor --> Agent
    Collect --> Agent
    Agent --> Dash
    Cron --> TG
    Collect --> Dash
```

## Tính năng chính

- **Dashboard hợp nhất:** doanh thu đa kênh (mục tiêu vs thực đạt), tồn kho phân loại (bán chạy / sắp hết / vốn đọng / hàng mới), gợi ý nhập hàng, xu hướng nhiều tháng.
- **Trợ lý AI (chat web + Telegram):** hỏi đáp bằng tiếng Việt trên **dữ liệu thật** — "tồn mã 428-1 còn bao nhiêu?", "nên nhập gì?", "doanh thu tháng này thế nào?".
- **Gợi ý nhập/xả hàng** bằng công thức (tốc độ bán + safety stock + lead time) — **không cần** Claude credit.
- **Telegram tự động:** báo cáo sáng 8h, cảnh báo SKU sắp hết mỗi 4 tiếng, nhắc đăng nhập lại khi phiên Q-ERP hết hạn.
- **Truy cập 1 mật khẩu chung** (`APP_ACCESS_CODE`) cho sếp & nhân viên; mở được từ LAN hoặc qua Cloudflare Tunnel.

## Tech stack

**Backend:** Express.js · TypeScript · Anthropic Claude SDK (Tool Use) · Playwright · node-cron · Winston
**Frontend:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Recharts · Lucide

## Chạy nhanh

```bash
# Backend (port 3001)
cd backend && npm install && npm run dev

# Frontend (port 3000) — cửa sổ khác
cd frontend && npm install && npm run dev

# Đăng nhập Q-ERP 1 lần để lưu phiên quét (hoặc bấm nút "Đăng nhập Q-ERP" trên web)
cd backend && npm run qerp:login
```

Hoặc trên Windows: double-click **`start.bat`** (chạy cả 2 server + mở trình duyệt). Tắt: **`stop.bat`**.
Chế độ production: **`start-prod.bat`**. Đưa ra internet 1 click: **`deploy-online.bat`** (Cloudflare tunnel + tự gửi link vào Telegram).

## Cấu hình (`backend/.env`)

Các nhóm biến chính (chi tiết đầy đủ trong [CLAUDE.md](./CLAUDE.md)):

| Nhóm           | Biến tiêu biểu                                                                  |
| -------------- | ------------------------------------------------------------------------------- |
| AI (Claude)    | `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`                                              |
| Telegram       | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (nhiều ID: ngăn cách dấu phẩy)          |
| Q-ERP scrape   | `QERP_PORTAL_URL`, `QERP_INVENTORY_URL`, `QERP_WAREHOUSE`, `QERP_HEADLESS=false` |
| Google Sheet   | `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_REVENUE_GID`, `GOOGLE_SHEET_MONTH_GIDS`, `GOOGLE_SHEET_COST_GID` |
| Gợi ý nhập     | `ADVISOR_LEAD_TIME_DAYS`, `ADVISOR_SAFETY_DAYS`, `ADVISOR_TARGET_COVER_DAYS`, `ADVISOR_DEAD_AGE_DAYS` |
| App            | `PORT=3001`, `FRONTEND_URL`, `APP_ACCESS_CODE`                                   |

## API (tóm tắt)

- `GET /health` · `GET /api/status` · `GET /api/auth/check`
- `POST /api/chat` · `POST /api/chat/stream` (SSE)
- `GET /api/data/*` — nguồn chính cho dashboard: `inventory-analysis`, `inventory-full`, `inventory-trend`, `purchase-advisory`, `revenue`, `pl`, `monthly-trend`, `qerp-status`, `latest`; `POST` `collect` · `scrape` · `qerp-login` · `analyze` · `sheet-webhook`
- `POST /api/erp/report/trigger` · `POST /api/erp/test/telegram`

Xem bảng endpoint đầy đủ trong [CLAUDE.md](./CLAUDE.md).

## Bảo trì

```bash
cd backend && npm run qerp:login    # đăng nhập lại khi phiên Q-ERP hết hạn
cd backend && npm run qerp:scrape   # quét thủ công 1 lần
```

## License

Dành riêng cho **HUSSIO**. Proprietary & confidential — triển khai nội bộ.
