# HUSSIO ERP — Rà soát code & Plan phát triển tối ưu

> Quét toàn bộ `backend/src` + `frontend/src`. Phần lớn "rác" đến từ việc **bỏ API Q-ERP trả phí**
> (chuyển sang scrape + Google Sheet) nhưng code cũ của hướng API vẫn còn nằm lại.

---

## 1) File / code KHÔNG còn dùng (xoá được — an toàn)

### Backend
| File / mục | Lý do |
|---|---|
| `lib/erpClient.ts` | Client API Glink **trả phí** — đã bỏ hướng này. |
| `tools/erpTools.ts` | 12 "tool" cho Claude đều gọi `erpClient` → **chết**. |
| `routes/erp.ts` (17/19 route) | `/inventory*`, `/orders*`, `/inbound*`, `/products`, `/warehouses`, `/carriers`, `/summary`, `/test-connection` đều gọi `erpClient` → lỗi. Chỉ **2 route còn sống**: `/report/trigger`, `/test/telegram` (Telegram) → tách ra giữ lại. |
| `scripts/checkSetup.ts`, `scripts/testSheet.ts` | Script dev cũ, tham chiếu cấu hình Q-ERP API cũ. |
| Cron **Job 3 + Job 4** (`scheduler.ts`) | "Nhắc đơn xuất 9h/14h" + "Tóm tắt tuần" gọi `erpClient` → **lỗi mỗi ngày**, không có dữ liệu đơn. |
| Dependencies `bull`, `ioredis` (+ `@types/bull`); env `REDIS_URL` | Không dùng ở bất kỳ đâu trong `src`. |

### Frontend
| File / mục | Lý do |
|---|---|
| `components/dashboard/OrdersTab.tsx`, `InboundTab.tsx` | Đã gỡ khỏi sidebar; chỉ còn `page.tsx` import nhánh không tới được. Gọi API trả phí. |
| `app/chat/page.tsx`, `app/dashboard/page.tsx` | Chỉ `redirect('/')`, lại dùng class theme cũ `bg-dark-950` (đã bỏ). |
| `lib/api.ts` (~18 hàm) | `getInventory, getLowStock, getLocationStock, getStockLog, getOrders, getUnshippedOrders, getOrderDetail, createOutboundOrder, cancelOrder, getInboundOrders, createInboundOrder, cancelInboundOrder, getProducts, getWarehouses, getCarriers, getErpSummary, testQerpConnection, getDataTrend` — không component nào còn gọi. |
| `app/page.tsx` | State + nhánh render Orders/Inbound (`pendingOrdersCount`, `ordersSearch`, `handleOrdersLoaded`) — chết sau khi gỡ nav. |

---

## 2) Logic sai / cần sửa

1. **🔴 Chat AI dùng tool API trả phí (chết):** `chat.ts → chatController → agentService → erpTools → erpClient`. Kể cả khi nạp credit Claude, chat gọi tool sẽ **lỗi** vì API Glink không hoạt động. → Phải thay bằng tool đọc **snapshot scrape + advisor + Google Sheet**. (Đây là lỗi logic lớn nhất còn lại.)
2. **🟠 Cron Job 3/4** gọi `erpClient` → log lỗi đỏ mỗi ngày, không gửi được gì hữu ích.
3. **🟠 Route `/api/erp/*` (phần Glink)** trả lỗi nếu bị gọi (hiện không ai gọi sau khi dọn nav, nhưng vẫn nên bỏ).

> ✅ Đã sửa trong phiên này: parser scrape đọc đúng `.result` + phân trang đủ 1.238 SKU · không ghi đè khi quét 0 SKU · fallback snapshot tồn kho gần nhất · proxy same-origin (1 link đủ) · login mật khẩu · Telegram đa-chat + `/ton` + `/report` · tự chọn tab doanh thu theo tháng.

---

## 3) Plan phát triển tối ưu (theo thứ tự ưu tiên)

### Phase 1 — Dọn dẹp (½ buổi, mình làm được ngay, không cần tài khoản)
- Xoá: `erpClient.ts`, `erpTools.ts`, `OrdersTab.tsx`, `InboundTab.tsx`, `app/chat`, `app/dashboard`, các hàm `/erp/*` chết trong `api.ts`.
- `routes/erp.ts`: giữ lại 2 route Telegram (chuyển vào `routes/data.ts`), xoá phần Glink.
- Bỏ Cron Job 3/4; gỡ deps `bull`/`ioredis`; bỏ `REDIS_URL`.
- Dọn `page.tsx` (bỏ state/nhánh Orders/Inbound).
- **Kết quả:** codebase gọn ~30–40%, hết log lỗi nền, `tsc` xanh.

### Phase 2 — AI Agent dùng dữ liệu THẬT (cốt lõi)
- Viết bộ tool mới cho chat: `get_inventory_analysis`, `get_purchase_advisory`, `get_revenue_pl`, `get_sku_stock` — đọc snapshot/advisor/sheet (không phụ thuộc API trả phí).
- Chat web + Telegram `@bot <hỏi>` trả lời được câu thật (tồn 428-19?, nên nhập gì?) khi có credit.

### Phase 3 — Bền vững vận hành
- Telegram **cảnh báo khi scrape lỗi / phiên Q-ERP hết hạn** (chủ động nhắc đăng nhập lại).
- Dọn snapshot cũ (giữ ~90 ngày).
- Vài test cho parser (`sheetClient.parseVndNumber`, `qerpScraper.mapItem`) để không vỡ thầm lặng.

### Phase 4 — Tính năng giá trị
- So sánh ngày/tuần (đã có lịch sử tồn kho); **xuất Excel/PDF** báo cáo cho họp.
- Đọc thêm tab Sheet: GMV T6, ROI từng kênh từ các file con (FB/Shopee/TikTok/Web), báo cáo theo format "Quy Trình BC" (Vượt/Đạt/Không đạt).

### Phase 5 — Triển khai & bảo mật
- Hoàn tất tên miền (`q-erp.hussio-vn.com` qua ngrok/Cloudflare) + Cloudflare Access (Google login) hoặc mật khẩu mạnh.
- Auto-start chế độ production khi mở máy.
