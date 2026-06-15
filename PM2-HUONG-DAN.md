# Chạy HUSSIO ERP 24/7 bằng PM2 (tự khởi động lại + tự lên sau reboot)

Mục tiêu: app **tự chạy mãi**, **tự hồi sinh khi crash**, và **tự lên lại khi mở máy** —
không cần ai mở `start.bat` bằng tay. Nhờ vậy dữ liệu realtime (cron quét mỗi 2h,
đọc Sheet mỗi 30 phút) + báo cáo Telegram 8/12/16/20h chạy đều, miễn máy còn bật.

> PM2 là trình quản lý tiến trình Node. Nó trông coi backend (3001) + frontend (3000),
> bật lại nếu chết, và lưu danh sách để khôi phục sau khi tắt/mở máy.

---

## ⚠️ Điều quan trọng nhất: PM2 phải chạy trong PHIÊN NGƯỜI DÙNG

Scraper Q-ERP mở **Chrome thật (non-headless)** vì QianYi chặn headless. Chrome chỉ mở được
khi có **desktop đang đăng nhập**. Vì vậy:

- ✅ **ĐÚNG:** PM2 chạy trong phiên đăng nhập của người dùng văn phòng → auto-start qua
  **thư mục Startup** (chạy khi đăng nhập). Đây là cách `pm2-setup.bat` cài.
- ❌ **SAI:** cài PM2/Node dạng **Windows Service / SYSTEM** (session 0). Lúc đó Playwright
  **không mở được Chrome** → quét kho hỏng âm thầm (web vẫn lên nhưng tồn kho không cập nhật).

---

## Cài đặt 1 lần

1. Đảm bảo đã từng **đăng nhập Q-ERP** ít nhất 1 lần (nút "Đăng nhập Q-ERP" trên web
   hoặc `npm run qerp:login`) — để có phiên Chromium lưu sẵn.
2. **Đóng app đang chạy thủ công** (nếu đang mở `start.bat`/`start-prod.bat`): chạy `stop.bat`.
   *(Hoặc bỏ qua — `pm2-setup.bat` sẽ tự giải phóng cổng 3000/3001.)*
3. Double-click **`pm2-setup.bat`**. Nó sẽ:
   - cài PM2 nếu thiếu,
   - giải phóng cổng 3000/3001,
   - `pm2 start ecosystem.config.cjs` (bật backend + frontend),
   - `pm2 save` (lưu để tự lên sau reboot),
   - chép `pm2-autostart.bat` vào thư mục **Startup** (tự chạy khi đăng nhập).
4. Xong. Kiểm tra `pm2 list` thấy **hussio-backend** và **hussio-frontend** đều **online**.

---

## Tự lên sau khi MẤT ĐIỆN / reboot (quan trọng cho 24/7 thật)

Auto-start qua Startup chỉ chạy **khi có người đăng nhập Windows**. Sau khi mất điện, máy
khởi động lại nhưng **dừng ở màn hình đăng nhập** → app chưa lên. Để tự động hoàn toàn:

1. Bật **auto-login Windows**: nhấn `Win + R` → gõ `netplwiz` → bỏ tick *"Người dùng phải
   nhập tên và mật khẩu"* → nhập mật khẩu tài khoản. Từ đó máy **tự đăng nhập** khi mở.
2. Tắt **Sleep/Hibernate**: Settings → Power → *Screen off* tuỳ ý, nhưng **Sleep = Never**.
3. (Khuyến nghị) Trong BIOS bật **"Restore on AC Power / Power On after power loss"** để máy
   tự bật lại khi có điện.

Chuỗi mong muốn: *có điện → máy bật → tự đăng nhập → Startup chạy `pm2 resurrect` → app lên.*

---

## Lệnh dùng hằng ngày

| Việc | Lệnh |
|---|---|
| Xem trạng thái | `pm2 list` |
| Xem log trực tiếp | `pm2 logs` (hoặc `pm2 logs hussio-backend`) |
| Khởi động lại | `pm2 restart all` |
| Tạm dừng | `pm2 stop all` (hoặc `pm2-stop.bat`) |
| Chạy lại sau khi dừng | `pm2 start all` |
| Xoá khỏi PM2 | `pm2 delete all` |
| Lưu lại trạng thái hiện tại | `pm2 save` |

> Sau khi sửa code và muốn áp dụng: `pm2 restart all` (chế độ dev tự nạp lại file,
> nhưng restart cho chắc).

---

## ❗ Đừng dùng lẫn lộn với start.bat / stop.bat

- Khi đã chạy PM2, **không mở `start.bat`** nữa (sẽ đụng cổng 3000/3001 với PM2).
- **`stop.bat` không tắt hẳn được PM2**: nó kill tiến trình theo cổng, nhưng PM2 có
  `autorestart` nên sẽ bật lại ngay. Muốn dừng thật: `pm2 stop all`.

---

## Phiên Q-ERP hết hạn

Bot Telegram sẽ nhắc khi phiên hết hạn (gạn trùng, không spam). Khi đó vào web
tab **Tra cứu tồn kho → "Đăng nhập Q-ERP"** (hoặc `npm run qerp:login`) để gia hạn.
App vẫn giữ dữ liệu lần quét tốt gần nhất, không bị trống.

---

## Dev vs Production

Hiện `ecosystem.config.cjs` chạy **chế độ dev** (`npm run dev`) — ưu điểm: sửa code là tự
nạp lại, không cần build, hợp khi còn phát triển liên tục. Nhược: tốn RAM hơn production.

Muốn chuyển **production** (nhẹ & nhanh hơn, hợp khi đã ổn định lâu dài):
1. Build trước: trong `backend` chạy `npm run build`, trong `frontend` chạy `npm run build`.
2. Sửa `ecosystem.config.cjs`:
   - backend: `script: 'dist/server.js'`, bỏ `args`/`shell`.
   - frontend: `script: './node_modules/next/dist/bin/next'`, `args: 'start -p 3000'`, `interpreter: 'node'`.
   - đổi `env` thành `NODE_ENV: 'production'`.
3. `pm2 restart all` rồi `pm2 save`. **Nhớ build lại mỗi lần sửa code.**

---

## Kết nối với phần đưa ra internet

PM2 chỉ lo "app luôn sống trên máy". Để sếp/nhân viên vào từ xa, kết hợp **Cloudflare Tunnel**
(`q-erp.hussio-vn.com`) như trong `TRIEN-KHAI-TEN-MIEN.md`. `cloudflared` cài dạng dịch vụ
Windows là hợp lệ (nó chỉ chuyển tiếp cổng 3000, không liên quan Chrome scrape).
