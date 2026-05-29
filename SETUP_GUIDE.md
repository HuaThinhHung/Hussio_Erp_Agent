# HUSSIO ERP Agent — Hướng Dẫn Cài Đặt

## Bước 1: Lấy Claude API Key (bắt buộc)

Claude AI là bộ não của hệ thống. Không có key này, chat sẽ không hoạt động.

1. Truy cập https://console.anthropic.com/settings/keys
2. Đăng nhập bằng tài khoản Anthropic (tạo mới nếu chưa có)
3. Nhấn **"Create Key"**
4. Đặt tên (vd: `hussio-erp-agent`), nhấn **Create**
5. **Copy toàn bộ key** (dạng `sk-ant-api03-xxxx...`) — chỉ hiện 1 lần!
6. Dán vào `backend/.env`:
   ```
   ANTHROPIC_API_KEY=sk-ant-api03-xxxxx...
   ```

---

## Bước 2: Lấy Telegram Bot Token + Chat ID

Telegram dùng để nhận thông báo tự động (8h sáng, cảnh báo hàng hết, nhắc đơn tồn đọng).

### 2.1. Tạo Bot mới

1. Mở Telegram, tìm kiếm **`@BotFather`**
2. Nhấn **Start** (hoặc gõ `/start`)
3. Gõ lệnh: `/newbot`
4. BotFather hỏi tên bot → nhập: `HUSSIO ERP Agent`
5. BotFather hỏi username → nhập (phải kết thúc bằng `bot`): `hussio_erp_bot`
   > Nếu bị trùng, thử: `hussio_erp_agent_bot`, `hussio_wms_bot`, v.v.
6. BotFather trả về token dạng:
   ```
   7123456789:AAExxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```
7. **Copy token này** và dán vào `backend/.env`:
   ```
   TELEGRAM_BOT_TOKEN=7123456789:AAExxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

### 2.2. Lấy Chat ID (để biết gửi vào đâu)

**Cách nhanh nhất:**

1. Mở Telegram, tìm bot vừa tạo (search tên bot)
2. Nhấn **Start** → gõ bất kỳ tin nhắn gì (vd: `hello`)
3. Mở trình duyệt, truy cập link này (thay `TOKEN` bằng token thật):
   ```
   https://api.telegram.org/bot7123456789:AAExxx.../getUpdates
   ```
4. Trang web trả về JSON, tìm dòng **`"id"`** trong phần `"chat"`:
   ```json
   {
     "result": [{
       "message": {
         "chat": {
           "id": 123456789,   ← đây là Chat ID của bạn
           "first_name": "Hung",
           ...
         }
       }
     }]
   }
   ```
5. Copy số đó và dán vào `backend/.env`:
   ```
   TELEGRAM_CHAT_ID=123456789
   ```

**Hoặc dùng Group Chat** (để cả team nhận thông báo):
1. Tạo group Telegram, thêm bot vừa tạo vào group
2. Gửi tin nhắn trong group
3. Truy cập link `getUpdates` như trên, Chat ID của group thường là số âm (vd: `-987654321`)

### 2.3. Test Telegram

Sau khi điền đủ, test bằng cách gọi API này trong browser:
```
https://api.telegram.org/bot{TOKEN}/sendMessage?chat_id={CHAT_ID}&text=Test+HUSSIO+Bot
```
Nếu nhận được tin nhắn "Test HUSSIO Bot" trong Telegram → thành công! ✅

---

## Bước 3: Lấy 800best / QianYi WMS Credentials

Liên hệ support 800best để nhận:
- **Partner Key** (`QERP_PARTNER_KEY`) — key bí mật để tạo chữ ký
- **Customer Code** (`QERP_CUSTOMER_CODE`) — mã khách hàng trong hệ thống

> 📧 Email support: [liên hệ qua website https://www.800best.com]
> 💬 Hoặc chat với account manager phụ trách HUSSIO

Sau khi có, điền vào `backend/.env`:
```
QERP_PARTNER_KEY=xxxxxxxxxxxxxx
QERP_CUSTOMER_CODE=xxxxxx
```

---

## Bước 4: Khởi Động Project

Sau khi điền đủ credentials vào `backend/.env`:

### Cách 1: Một lần bấm (Windows)
```
Double-click file: start.bat
```
Tự động mở 2 terminal (backend + frontend) và mở browser tại http://localhost:3000

### Cách 2: Thủ công

**Terminal 1 — Backend:**
```bash
cd hussio-erp-agent/backend
npm run dev
```

**Terminal 2 — Frontend:**
```bash
cd hussio-erp-agent/frontend
npm run dev
```

Sau đó mở trình duyệt: **http://localhost:3000**

---

## Kiểm Tra Hoạt Động

| URL | Mô tả | Kỳ vọng |
|-----|-------|---------|
| http://localhost:3001/health | Backend health check | `{"status":"ok"}` |
| http://localhost:3001/api/erp/warehouses | Danh sách kho | Dữ liệu từ WMS |
| http://localhost:3000 | Trang chủ | Giao diện HUSSIO |
| http://localhost:3000/chat | Chat AI | Hỏi bằng tiếng Việt |
| http://localhost:3000/dashboard | Dashboard | Tồn kho + đơn hàng |

---

## Các Lỗi Thường Gặp

| Lỗi | Nguyên nhân | Cách sửa |
|-----|-------------|----------|
| `Cannot find module` | node_modules chưa cài | Chạy `npm install` trong folder đó |
| `ANTHROPIC_API_KEY is required` | Chưa điền API key | Điền key vào `backend/.env` |
| `Glink API Error` | Sai partner key / customer code | Kiểm tra lại credentials WMS |
| `credit balance is too low` | Tài khoản Claude hết credit | Nạp credit tại console.anthropic.com → Billing |
| `invalid x-api-key` | Sai/thiếu ANTHROPIC_API_KEY | Điền key hợp lệ vào `backend/.env`, restart backend |
| `CORS error` | Frontend không kết nối được backend | Kiểm tra backend đang chạy port 3001 |

---

## Cấu Trúc Project

```
hussio-erp-agent/
├── backend/
│   ├── .env                ← Điền credentials tại đây
│   ├── src/
│   │   ├── lib/
│   │   │   ├── erpClient.ts      ← Glink WMS API client
│   │   │   └── telegramBot.ts    ← Telegram bot + báo cáo Q-ERP
│   │   ├── tools/erpTools.ts     ← Claude tool definitions (12 tools)
│   │   ├── services/agentService.ts ← AI agent logic
│   │   ├── routes/erp.ts         ← REST API endpoints
│   │   └── jobs/scheduler.ts     ← Cron jobs + Telegram
│   └── package.json
├── frontend/
│   ├── .env.local          ← Chỉ cần NEXT_PUBLIC_BACKEND_URL
│   └── src/
│       ├── app/
│       │   ├── page.tsx          ← Trang chủ
│       │   ├── chat/page.tsx     ← Chat AI
│       │   └── dashboard/page.tsx ← Dashboard
│       └── lib/api.ts            ← API calls tới backend
├── start.bat    ← Khởi động cả 2 server (Windows)
├── stop.bat     ← Tắt cả 2 server
└── docker-compose.yml  ← Chạy bằng Docker
```
