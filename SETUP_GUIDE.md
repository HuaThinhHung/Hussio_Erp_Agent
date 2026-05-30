# HUSSIO ERP Agent — Hướng Dẫn Cài Đặt

> Hệ thống **không dùng API Q-ERP trả phí**. Dữ liệu kho lấy bằng cách **đăng nhập + quét portal Q-ERP** (Playwright) trên một máy luôn mở; doanh thu đọc từ **Google Sheet** (read-only). Xem kiến trúc đầy đủ ở [CLAUDE.md](./CLAUDE.md).

## Bước 1: Lấy Claude API Key (cho phần Chat/Phân tích AI)

Claude là bộ não phân tích. Thiếu key này thì chat/phân tích AI không chạy (nhưng dashboard, báo cáo `/report`, gợi ý nhập hàng vẫn hoạt động vì tính bằng công thức).

1. Truy cập https://console.anthropic.com/settings/keys
2. Đăng nhập tài khoản Anthropic (tạo mới nếu chưa có)
3. Nhấn **"Create Key"**, đặt tên (vd `hussio-erp-agent`) → **Create**
4. **Copy key** (dạng `sk-ant-api03-xxxx...`) — chỉ hiện 1 lần!
5. Dán vào `backend/.env`:
   ```
   ANTHROPIC_API_KEY=sk-ant-api03-xxxxx...
   CLAUDE_MODEL=claude-sonnet-4-6
   ```
   > Cần nạp credit (vài đô) tại console.anthropic.com → Billing để chat hoạt động.

---

## Bước 2: Lấy Telegram Bot Token + Chat ID

Telegram dùng để nhận báo cáo tự động (8h sáng) và cảnh báo SKU sắp hết.

### 2.1. Tạo Bot

1. Mở Telegram, tìm **`@BotFather`** → **Start**
2. Gõ `/newbot` → đặt tên (`HUSSIO ERP Agent`) → username kết thúc bằng `bot` (vd `hussio_erp_bot`)
3. Copy token dạng `7123456789:AAExxxx...` → dán vào `backend/.env`:
   ```
   TELEGRAM_BOT_TOKEN=7123456789:AAExxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

### 2.2. Lấy Chat ID

Cách dễ nhất — dùng chính bot (sau khi đã chạy app ở Bước 5):

1. Nhắn tin bất kỳ cho bot (chat riêng), hoặc thêm bot vào **group** rồi gõ `/id`
2. Bot trả về **Chat ID** ngay trong tin nhắn
3. Dán vào `backend/.env` (nhiều ID — chat riêng + group — ngăn cách dấu phẩy):
   ```
   TELEGRAM_CHAT_ID=123456789,-1009876543210
   ```

> Cách thủ công: nhắn bot 1 câu rồi mở `https://api.telegram.org/bot<TOKEN>/getUpdates`, tìm `"chat":{"id":...}`. Group thường là số âm.

---

## Bước 3: Kết nối Q-ERP (đăng nhập 1 lần — không cần partner key)

Khai báo URL portal và mã kho trong `backend/.env`:
```
QERP_PORTAL_URL=<URL trang đăng nhập portal QianYi>
QERP_INVENTORY_URL=<URL trang tồn kho cần quét>
QERP_WAREHOUSE=HUSSIO_01
QERP_HEADLESS=false        # QianYi chặn headless → để Chrome thật mở ra
```

Đăng nhập 1 lần để lưu phiên (cửa sổ Chrome sẽ mở — đăng nhập Q-ERP như bình thường, kể cả OTP/MFA):
```bash
cd backend && npm run qerp:login
```
> Hoặc sau khi mở web (Bước 5), bấm nút **"Đăng nhập Q-ERP"** trên dashboard — không cần terminal.
> Khi phiên hết hạn, hệ thống sẽ **nhắc qua Telegram** để đăng nhập lại.

---

## Bước 4: Kết nối Google Sheet doanh thu (read-only)

Mở quyền xem cho file Sheet (Anyone with link → Viewer), rồi điền vào `backend/.env`:
```
GOOGLE_SHEET_ID=<ID file tổng hợp (Cha)>
GOOGLE_SHEET_REVENUE_GID=<gid tab doanh thu>
GOOGLE_SHEET_MONTH_GIDS=<map tháng→gid, vd 1:111,2:222,...>
GOOGLE_SHEET_COST_GID=<gid tab chi phí (cho P&L)>
```
> `ID` và `gid` lấy ngay trên URL Sheet: `.../d/<ID>/edit?gid=<gid>`.

---

## Bước 5: Đặt mật khẩu mở web + Khởi động

Đặt 1 mật khẩu chung cho sếp & nhân viên mở web:
```
APP_ACCESS_CODE=hussio2026
PORT=3001
FRONTEND_URL=http://localhost:3000
```

Khởi động:

**Windows (1 bấm):** double-click **`start.bat`** → mở cả 2 server + trình duyệt tại http://localhost:3000

**Thủ công:**
```bash
cd backend  && npm install && npm run dev   # Terminal 1 (port 3001)
cd frontend && npm install && npm run dev   # Terminal 2 (port 3000)
```

---

## Kiểm tra hoạt động

| URL                                          | Kỳ vọng                                  |
| -------------------------------------------- | ---------------------------------------- |
| http://localhost:3001/health                 | `{"status":"ok"}`                        |
| http://localhost:3001/api/data/qerp-status   | Trạng thái phiên Q-ERP + lần quét gần nhất|
| http://localhost:3000                         | Màn đăng nhập mã → vào workspace HUSSIO   |

Sau khi vào web: bấm **"Đăng nhập Q-ERP"** → **"Quét tồn kho"** để có dữ liệu đầu tiên, rồi xem các tab Tổng quan / Phân tích / Gợi ý nhập hàng / Tồn kho. Thử Chat AI bằng tiếng Việt.

---

## Lỗi thường gặp

| Lỗi                              | Nguyên nhân                          | Cách sửa                                            |
| -------------------------------- | ------------------------------------ | --------------------------------------------------- |
| `Cannot find module`             | chưa cài deps                        | `npm install` trong `backend/` và `frontend/`       |
| Chat báo `credit balance too low`| Claude hết credit                    | Nạp credit ở console.anthropic.com → Billing        |
| Chat báo `invalid x-api-key`     | Sai/thiếu `ANTHROPIC_API_KEY`        | Điền key hợp lệ vào `backend/.env`, khởi động lại    |
| Dashboard trống / 0 SKU          | Chưa quét hoặc phiên Q-ERP hết hạn   | Bấm "Đăng nhập Q-ERP" → "Quét tồn kho" (hoặc `npm run qerp:login`) |
| Không đọc được doanh thu         | Sheet chưa mở quyền xem / sai gid    | Mở quyền Viewer + kiểm tra `GOOGLE_SHEET_*`         |
| Không nhận tin Telegram          | Sai token / chưa có Chat ID          | Kiểm tra `TELEGRAM_*`; gõ `/id` cho bot để lấy ID   |

---

## Cấu trúc rút gọn

```
hussio-erp-agent/
├── backend/   (.env · src/lib qerpScraper·sheetClient·telegramBot · src/services · src/tools/dataTools.ts · src/routes/data.ts · jobs/scheduler.ts)
├── frontend/  (.env.local · src/app/page.tsx · components/dashboard · lib/api.ts)
├── start.bat / stop.bat / start-prod.bat / deploy-online.bat
└── CLAUDE.md · README.md · HUONG_DAN.md · TRIEN-KHAI-TEN-MIEN.md
```

> Chi tiết đầy đủ: [CLAUDE.md](./CLAUDE.md).
