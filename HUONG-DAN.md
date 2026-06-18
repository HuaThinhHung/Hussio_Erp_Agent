# HUSSIO ERP Agent — Hướng dẫn (cài đặt · vận hành · triển khai)

Trung tâm điều hành (AI COO) cho HUSSIO: tự lấy **tồn kho Q-ERP** (quét portal, không dùng API trả phí) + **doanh thu Google Sheet** (read-only) → dashboard + báo cáo Telegram + chat AI. Kiến trúc đầy đủ: [CLAUDE.md](./CLAUDE.md) · Roadmap: [KE-HOACH-MO-RONG-QERP.md](./KE-HOACH-MO-RONG-QERP.md).

> **Máy chủ phải là Windows có màn hình** (không phải VPS cloud): scraper Q-ERP mở **Chrome thật** + đăng nhập tay (QianYi chặn headless). "Server" = 1 mini-PC/PC cũ để bật 24/7.

---

## 1. Cài đặt lần đầu (trên máy chủ)

1. Cài **Node.js** (nodejs.org) + **Git** (git-scm.com) + **Google Chrome**.
2. Tải code:
   ```bash
   git clone https://github.com/HuaThinhHung/Hussio_Erp_Agent.git
   cd Hussio_Erp_Agent
   ```
3. Cài thư viện + trình duyệt cho scraper:
   ```bash
   cd backend  && npm install && npx playwright install chromium
   cd ../frontend && npm install && cd ..
   ```
4. Tạo `backend/.env` (xem mục 2). Nếu chuyển từ máy cũ: **copy `backend/.env`** sang (USB/chat riêng) — file này đã được `.gitignore`, không lên GitHub.
5. Đăng nhập Q-ERP 1 lần (phiên lưu riêng từng máy):
   ```bash
   cd backend && npm run qerp:login
   ```
   (Hoặc sau khi mở web, bấm nút **“Đăng nhập Q-ERP”** trên dashboard — không cần terminal.)

---

## 2. Cấu hình `backend/.env`

```bash
# ── AI (đa provider — chọn qua AI_PROVIDER) ──
AI_PROVIDER=gemini                 # gemini (MIỄN PHÍ, mặc định) | claude (cần credit)
GEMINI_API_KEY=...                 # key free tại aistudio.google.com → Get API key
GEMINI_MODEL=gemini-2.5-flash
ANTHROPIC_API_KEY=sk-ant-...       # chỉ cần khi AI_PROVIDER=claude
CLAUDE_MODEL=claude-sonnet-4-6

# ── Telegram (báo cáo + cảnh báo) ──
TELEGRAM_BOT_TOKEN=7123456789:AAE...   # tạo bot qua @BotFather → /newbot
TELEGRAM_CHAT_ID=123456789,-1009876543210  # nhiều ID ngăn cách dấu phẩy; gõ /id cho bot để lấy

# ── Q-ERP scrape (Playwright — KHÔNG dùng API trả phí) ──
QERP_PORTAL_URL=<URL đăng nhập portal QianYi>
QERP_INVENTORY_URL=<URL trang tồn kho>
QERP_WAREHOUSE=HUSSIO_01
QERP_HEADLESS=false                # QianYi chặn headless → Chrome thật

# ── Google Sheet doanh thu (read-only) ──
GOOGLE_SHEET_ID=<ID file tổng hợp>          # lấy trên URL: .../d/<ID>/edit?gid=<gid>
GOOGLE_SHEET_REVENUE_GID=<gid tab doanh thu>
GOOGLE_SHEET_MONTH_GIDS=1:111,2:222,...     # map tháng→gid
GOOGLE_SHEET_COST_GID=<gid tab chi phí>     # cho P&L

# ── Đăng nhập web (2 tài khoản admin · ceo) ──
AUTH_USERS=admin,ceo
AUTH_PASSWORD=hussio2026           # mật khẩu chung; ĐỔI NGAY khỏi mặc định. Để trống = tắt đăng nhập
# AUTH_PASSWORD_ADMIN=... / AUTH_PASSWORD_CEO=...   # (tuỳ chọn) mật khẩu riêng từng người
AUTH_SECRET=<chuỗi ngẫu nhiên ≥32 ký tự>   # ký token phiên — nên đặt

# ── App ──
PORT=3001
FRONTEND_URL=http://localhost:3000
```

> Google Sheet: mở quyền **Anyone with link → Viewer**. `ID`/`gid` lấy ngay trên URL Sheet.

---

## 3. Chạy app

- **Windows (1 bấm):** double-click **`start.bat`** → mở cả 2 server + trình duyệt tại http://localhost:3000.
  Để 2 cửa sổ đen ("HUSSIO Backend/Frontend") chạy ẩn — **đừng tắt** (tắt = app dừng). Tắt app: **`stop.bat`**.
- **Production (ổn định, chạy lâu dài):** **`start-prod.bat`** (build rồi chạy `node`).
- **Thủ công:**
  ```bash
  cd backend  && npm run dev   # Terminal 1 (port 3001)
  cd frontend && npm run dev   # Terminal 2 (port 3000)
  ```

**Kiểm tra:** `http://localhost:3001/health` → `{"status":"ok"}` · `http://localhost:3000` → màn đăng nhập.

---

## 4. Đăng nhập web

- 2 tài khoản **`admin`** · **`ceo`**, mật khẩu mặc định **`hussio2026`** (đổi trong `AUTH_PASSWORD`). Phiên nhớ ~7 ngày trên thiết bị; thoát bằng **“Đăng xuất”** ở sidebar.
- Đổi mật khẩu/secret xong → chạy lại `stop.bat` + `start.bat`.

---

## 5. Dùng hằng ngày

**Telegram (dễ nhất):** bot tự gửi báo cáo **8h · 12h · 16h · 20h** (doanh thu từng kênh, lợi nhuận, tồn kho, vốn đọng, hàng sắp hết). Gõ **/report** để lấy ngay · **/ton `<mã>`** tra tồn 1 SKU · **/id** xem chat ID.

**Web:** máy chủ `http://localhost:3000`; máy/điện thoại cùng wifi: `http://<IP-máy-chủ>:3000`. Tab chính: Tổng quan · Tổng quan KD · Bộ não AI · Chiến lược AI · Phân tích hàng · Gợi ý nhập hàng · Tồn kho · báo cáo 4 kênh. Chat AI hỏi tiếng Việt.

**Khi nào bấm nút Q-ERP?** (thanh trạng thái ở tab Phân tích hàng / Tồn kho)
- 🟢 *Đã kết nối* → không cần làm gì (tự quét mỗi ~2h). Muốn số mới ngay: **“Quét ngay”**.
- 🟠 *Chưa kết nối* → **“Đăng nhập Q-ERP”** → cửa sổ Chrome mở trên máy chủ → đăng nhập (kể cả OTP) → để yên, app tự lưu.

> Mỗi lần quét, Chrome bật ~30s rồi tự đóng — **đừng tắt giữa chừng**. Phiên hết hạn → app nhắc qua Telegram; dữ liệu lần quét tốt gần nhất vẫn giữ.

---

## 6. Triển khai online qua tên miền (`erp.hussio-vn.com`)

App vẫn chạy localhost trên máy chủ; **Cloudflare Tunnel** đưa ra tên miền — không mở cổng router, không cần IP tĩnh.

1. **Bảo mật trước khi public:** đặt repo GitHub **Private** (repo chứa ID Sheet); `backend/.env` đã gitignore — copy tay sang máy mới, không commit.
2. Đưa `hussio-vn.com` về **Cloudflare** (đổi nameserver ở Squarespace). **Giữ nguyên 100% bản ghi email/Shopify** (MX, TXT/SPF/DKIM/DMARC, A/CNAME Shopify & GitHub Pages) — thiếu MX/TXT là **đứt email công ty**.
3. **Cloudflare Tunnel** (Zero Trust → Networks → Tunnels → Create): chọn Windows → chạy lệnh `cloudflared.exe service install <token>` bằng **CMD Administrator** trên máy chủ → cloudflared thành **dịch vụ Windows tự chạy 24/7**.
4. Public Hostname: **`erp.hussio-vn.com` → HTTP → `localhost:3000`**. Mở thử trên 4G.
5. **Cloudflare Access** (Zero Trust → Access → Applications → Self-hosted): domain `erp.hussio-vn.com`, policy Allow **Emails ending in `@hussio-vn.com`** (hoặc liệt kê email sếp/nhân viên) — web hiện doanh thu nên bắt buộc khoá.

**Giữ 24/7:** máy chủ luôn bật; `cloudflared` (dịch vụ) tự lên cùng Windows; app tự chạy bằng `cai-tu-dong-chay.bat`. Thỉnh thoảng gia hạn phiên Q-ERP.

---

## 7. Đồng bộ code 2 máy (phát triển ↔ server)

GitHub là điểm gặp. **Chỉ sửa code ở 1 máy (máy phát triển)**, server chỉ kéo về.

- **Máy phát triển:** `git add . && git commit -m "..." && git push`.
- **Máy server:** double-click **`update.bat`** (tự `git pull` + cài deps nếu cần). Dev mode tự nạp lại; nếu chưa đổi → `stop.bat` rồi `start.bat`.
- Luôn `git pull` trước khi sửa. Server **không sửa trực tiếp** (tránh xung đột).

---

## 8. Sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `Cannot find module` | `npm install` trong `backend/` và `frontend/` |
| Web "không kết nối được" | Máy chủ đã chạy `start.bat`? Cùng wifi công ty? |
| Dashboard trống / 0 SKU | Bấm "Đăng nhập Q-ERP" → "Quét ngay" (hoặc `npm run qerp:login`) |
| Không đọc được doanh thu | Sheet chưa mở quyền Viewer / sai `GOOGLE_SHEET_*` |
| Không nhận tin Telegram | Sai `TELEGRAM_BOT_TOKEN` / chưa có Chat ID (gõ `/id`) |
| Chat AI lỗi `credit`/`x-api-key` | Dùng `AI_PROVIDER=gemini` (free) hoặc nạp credit/điền key Claude hợp lệ |
| `erp.hussio-vn.com` báo 502 | App máy chủ chưa chạy / tunnel chưa HEALTHY |
| Email công ty không nhận được | Thiếu bản ghi MX/TXT trên Cloudflare → thêm cho khớp Squarespace |
| `update.bat` báo xung đột | Server bị sửa code tay → đừng sửa trên server |
