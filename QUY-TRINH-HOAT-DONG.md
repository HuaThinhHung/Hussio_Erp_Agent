# HUSSIO ERP — Quy Trình Hoạt Động & Liên Kết Tích Hợp

> Tài liệu này giải thích **web chạy như thế nào**, **lấy dữ liệu từ đâu**, và **mỗi dịch vụ bên ngoài (Google Sheet, Q-ERP, Claude, Telegram) nối qua API/giao thức nào**.
> Tài liệu kỹ thuật đầy đủ (cấu trúc thư mục, biến môi trường): xem [CLAUDE.md](./CLAUDE.md).

---

## 1) Toàn cảnh 1 phút

```
NGUỒN DỮ LIỆU                BỘ NÃO (Backend 3001)              ĐẦU RA
─────────────                ─────────────────────              ──────
Q-ERP portal  ──(quét)──►   collectService                    ┌─► Web Dashboard (3000)
(QianYi WMS)                 └─ lưu Snapshot JSON theo ngày ───┤   (sếp & nhân viên)
                                  │                            │
Google Sheet  ──(đọc CSV)──►      ├─ advisorService (công thức)│
(doanh thu)                       ├─ Claude AI (4 tool)        └─► Telegram Bot
                                  └─ analysisService (COO)         (báo cáo · cảnh báo · hỏi đáp)
```

**Ý tưởng cốt lõi:** không mua API Q-ERP (40tr/năm). Thay vào đó **đăng nhập + quét** portal mỗi sáng, **đọc Google Sheet** doanh thu, gộp thành *snapshot* rồi để Dashboard + AI + Telegram dùng chung.

---

## 2) Quy trình một ngày (tự động)

| Giờ (VN)    | Việc hệ thống tự làm                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| **05:00**   | Kiểm tra phiên đăng nhập Q-ERP còn hạn → **quét tồn kho** (Playwright) + **đọc doanh thu** (Sheet) → lưu `data/snapshots/<ngày>.json`. Phiên hết hạn → Telegram nhắc đăng nhập lại. |
| **08:00**   | Cập nhật lại doanh thu mới nhất + **gửi báo cáo tổng hợp** qua Telegram.                               |
| **Mỗi 4h**  | **Cảnh báo SKU sắp hết** (đọc từ snapshot đã phân loại — không gọi gì trả phí).                        |
| Bất cứ lúc nào | Sếp/nhân viên mở web hoặc nhắn Telegram → hệ thống trả lời từ snapshot + Sheet (realtime).          |

> Máy chạy backend cần **luôn mở** (vì Q-ERP chặn quét ẩn → phải mở Chrome thật giữ phiên đăng nhập).

---

## 3) Bảng liên kết tích hợp — "Google/dịch vụ nào nối API nào"

| Dịch vụ ngoài            | Nối qua (API / giao thức)                                   | Chiều dữ liệu              | Dùng để                              | Biến môi trường (`.env`)                                                | File xử lý                                  |
| ------------------------ | ----------------------------------------------------------- | -------------------------- | ------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------- |
| **Q-ERP / QianYi WMS**   | **Playwright** mở Chrome thật, đăng nhập portal + đọc trang | **CHỈ ĐỌC** (quét/scrape)  | Tồn kho, tốc độ bán 30N, giá vốn     | `QERP_PORTAL_URL`, `QERP_INVENTORY_URL`, `QERP_WAREHOUSE`, `QERP_HEADLESS` | `lib/qerpScraper.ts`, `services/qerpLoginService.ts` |
| **Google Sheet**         | **gviz CSV export** (`/gviz/tq?tqx=out:csv` — HTTP GET)     | **CHỈ ĐỌC tuyệt đối**      | Doanh thu, chi phí, P&L, xu hướng    | `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_REVENUE_GID`, `GOOGLE_SHEET_MONTH_GIDS`, `GOOGLE_SHEET_COST_GID` | `lib/sheetClient.ts`                        |
| **Anthropic Claude**     | **REST API** (SDK `@anthropic-ai/sdk`, Tool Use)            | Gọi (trả phí theo token)   | Chat hỏi đáp, phân tích COO          | `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`                                     | `services/agentService.ts`, `analysisService.ts`, `tools/dataTools.ts` |
| **Telegram Bot**         | **Bot API** (long-polling `getUpdates` + `sendMessage`)     | Đọc tin nhắn + Gửi tin     | Báo cáo, cảnh báo, hỏi đáp qua chat  | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (nhiều ID, ngăn dấu phẩy)      | `lib/telegramBot.ts`, `jobs/scheduler.ts`   |
| **Google Apps Script**   | **Webhook HTTP POST** → `/api/data/sheet-webhook`           | Nhận tín hiệu Sheet đổi    | Đồng bộ doanh thu **tức thời**       | `SHEET_WEBHOOK_SECRET`                                                  | `routes/data.ts`                            |
| **Cloudflare Tunnel**    | `cloudflared` quick tunnel                                  | Đưa web ra internet        | Cho sếp xem từ xa (link tạm)         | — (chạy qua `deploy-online.bat`)                                        | `deploy-online.cjs`                         |

> ⚠️ **Quan trọng về Google Sheet:** hệ thống dùng **bản xuất CSV chỉ-đọc** (gviz). Hoàn toàn **không có lệnh ghi/sửa/xoá** — nhân viên vẫn cập nhật Sheet bình thường, hệ thống chỉ "đọc bản photo". Điều kiện: Sheet để **"Bất kỳ ai có liên kết → Người xem"**.
> ⚠️ **Q-ERP không dùng API trả phí.** `QERP_PARTNER_KEY` / `QERP_CUSTOMER_CODE` còn trong `.env` chỉ để hiện **cờ trạng thái** ở `/api/status` (di sản cũ) — không còn gọi API Glink.

---

## 4) Các liên kết Google Sheet

### File đang đọc (hiện tại)

- **Tổng hợp (Cha):** `https://docs.google.com/spreadsheets/d/18HrC7Vc6t2TNyCHHoMph1JBxBy-xBg8I-_woB9Vzy18`
  → đây là `GOOGLE_SHEET_ID` mặc định. Mỗi **tháng 1 tab (gid)**, hệ thống **tự chọn tab theo tháng hiện tại**:

  | Tháng | gid (tab)    | Ghi chú       |
  | ----- | ------------ | ------------- |
  | T4    | `18184637`   | T4-2026       |
  | T5    | `422540415`  | T5-2026 (mặc định fallback) |
  | T6    | `2088378523` | GMV T6-2026   |

  > Map này nằm sẵn trong `sheetClient.ts`; có thể ghi đè/bổ sung qua env `GOOGLE_SHEET_MONTH_GIDS` (JSON, vd `{"7":"123456","8":"234567"}`) **mà không cần sửa code**. Tab chi phí dùng `GOOGLE_SHEET_COST_GID` cho phần P&L.

  **URL thực tế hệ thống gọi (ví dụ tháng 5):**
  ```
  https://docs.google.com/spreadsheets/d/18HrC7.../gviz/tq?tqx=out:csv&gid=422540415&_cb=<timestamp>
  ```
  (`_cb` = chống cache → luôn lấy số mới nhất, gần như realtime.)

### File con theo kênh (CHƯA đọc — hạng mục Phase 4)

| Kênh         | Link                                                                            |
| ------------ | ------------------------------------------------------------------------------- |
| **Shopee**   | `https://docs.google.com/spreadsheets/d/1Ip6DKIluu8m88pVCYqAfv34LmFXPqC5DSxNWBJQATB8` |
| **TikTok**   | `https://docs.google.com/spreadsheets/d/1zDCt2_6P9XZgGZ_btiO552Iiyf0yUqIgjjBKPBsKQPQ` |
| **Facebook** | `https://docs.google.com/spreadsheets/d/1e-974qmSDm6UiC5rVzdTO62S4Juvzsab`            |
| **Web**      | `https://docs.google.com/spreadsheets/d/1q3ES1Jbq_-nXZVTgiM7KLSoeTq4WR_b5fvw8tXuwUVw` |

> **Mục tiêu Phase 4:** đọc thêm 4 file con này (GMV/ROI từng kênh) qua đúng cơ chế gviz CSV ở trên → hiển thị chi tiết từng kênh trên web realtime. (Cần xem layout từng file để viết parser phù hợp.)

---

## 5) Web đọc dữ liệu từ đâu (Tab → Endpoint → Nguồn)

Frontend gọi backend **same-origin** qua `/api/...` (Next.js rewrite → cổng 3001).

| Màn hình / Tab          | Endpoint backend                       | Nguồn dữ liệu gốc          |
| ----------------------- | -------------------------------------- | -------------------------- |
| **Tổng quan**           | `/api/data/revenue`, `/api/data/pl`, `/api/data/monthly-trend`, `/api/data/inventory-analysis` | Google Sheet + Snapshot scrape |
| **Phân tích hàng hoá**  | `/api/data/inventory-analysis`, `/api/data/inventory-trend` | Snapshot scrape            |
| **Gợi ý nhập hàng**     | `/api/data/purchase-advisory`          | `advisorService` (công thức từ snapshot) |
| **Tra cứu tồn kho**     | `/api/data/inventory-full`             | Snapshot scrape            |
| **Trạng thái / nút quét** | `/api/data/qerp-status`, `POST /api/data/qerp-login`, `POST /api/data/scrape`, `POST /api/data/collect` | Q-ERP portal (Playwright) |
| **Chat AI**             | `POST /api/chat` · `POST /api/chat/stream` | Claude + 4 tool đọc snapshot/sheet |

---

## 6) Một câu hỏi trên Chat đi qua đâu?

```
Người dùng hỏi (web hoặc Telegram)
   │
   ▼
agentService.runAgent()  ──►  Claude (Anthropic API)
   │                              │  Claude tự chọn tool cần dùng:
   │                              ▼
   │         ┌─ get_inventory_overview ─► Snapshot tồn kho (scrape)
   │         ├─ get_sku_stock          ─► Snapshot tồn kho (scrape)
   │         ├─ get_purchase_advisory  ─► advisorService (công thức)
   │         └─ get_revenue_pl         ─► Google Sheet (doanh thu/P&L)
   │                              │
   ▼                              ▼
Trả lời tiếng Việt  ◄──  Claude tổng hợp số liệu THẬT (không bịa)
```

> Tool trả về dữ liệu **đã rút gọn** (KPI + top-list) để tiết kiệm token Claude. Nếu chưa có snapshot, tool báo "cần quét Q-ERP trước" → AI nói thật, không bịa số.

---

## 7) Bảo mật & giới hạn (đã thiết kế sẵn)

- **Google Sheet: chỉ đọc** — không thể sửa/xoá file gốc (dùng bản xuất CSV).
- **Web có mật khẩu chung** `APP_ACCESS_CODE` (màn đăng nhập trước khi vào).
- **Telegram đa-chat** — báo cáo gửi tới mọi ID trong `TELEGRAM_CHAT_ID` (chat riêng + nhóm).
- **Claude trả phí theo token** — phần báo cáo `/report`, gợi ý nhập hàng, cảnh báo tồn kho **không cần Claude** (tính bằng công thức) nên vẫn chạy kể cả khi hết credit.
- **Quét Q-ERP cần máy luôn mở** + đăng nhập lại định kỳ (hệ thống tự nhắc qua Telegram khi phiên hết hạn).
```
