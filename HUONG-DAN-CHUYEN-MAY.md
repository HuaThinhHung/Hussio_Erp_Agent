# Chuyển HUSSIO ERP sang máy khác làm server + đồng bộ code 2 bên

Mục tiêu: một **máy server** (chạy 24/7, giữ `erp.hussio-vn.com` sống) tách khỏi máy bạn
dùng hằng ngày. Bạn vẫn **phát triển code ở máy mình**, đẩy lên GitHub, server kéo về —
**code đồng bộ 2 bên qua GitHub**.

> ⚠️ Vì sao phải là máy **Windows có màn hình** (không phải VPS cloud)?
> Scraper Q-ERP mở **Chrome thật** + đăng nhập tay (captcha) → bắt buộc máy có desktop.
> Nên "server" ở đây = 1 mini-PC / PC cũ để riêng, KHÔNG phải cloud headless.

---

## 0) BẢO MẬT — làm TRƯỚC khi push lên GitHub (bắt buộc)

| Việc | Vì sao |
|---|---|
| Đặt repo GitHub thành **Private** | Repo có ID Google Sheet → public là lộ doanh thu. (github.com → repo → Settings → Danger Zone → Change visibility) |
| **Xoay token Cloudflare Tunnel** | Token cũ từng nằm trong lịch sử git. Cloudflare → Zero Trust → Tunnels → tạo tunnel/token mới. |
| KHÔNG đưa `backend/.env` lên GitHub | Đã được `.gitignore` (an toàn). Copy tay sang máy mới ở bước dưới. |

---

## 1) Cài đặt 1 lần trên MÁY SERVER (máy mới)

1. Cài **Node.js** (nodejs.org) + **Git** (git-scm.com) + **Google Chrome**.
2. Mở **Git Bash** hoặc CMD, tải code về:
   ```
   git clone https://github.com/HuaThinhHung/Hussio_Erp_Agent.git
   cd Hussio_Erp_Agent
   ```
3. **Copy `backend/.env`** từ máy cũ sang (USB / chat riêng) — đặt vào `backend/.env`.
   Nếu máy cũ có `frontend/.env.local` thì copy luôn (thường để trống cũng được).
4. Cài thư viện + trình duyệt cho scraper:
   ```
   cd backend  && npm install && npx playwright install chromium
   cd ../frontend && npm install
   cd ..
   ```
5. **Đăng nhập Q-ERP trên máy này** (phiên lưu riêng từng máy):
   ```
   cd backend && npm run qerp:login
   ```
   (Hoặc sau khi mở app, bấm nút **"Đăng nhập Q-ERP"** trên web.)
6. Chạy app: double-click **`start.bat`** → mở `http://localhost:3000` kiểm tra.

---

## 2) Đưa `erp.hussio-vn.com` về máy server (Cloudflare Tunnel)

App vẫn chạy localhost trên máy server; Cloudflare Tunnel đưa ra tên miền.

1. Cài `cloudflared` **trên máy server** (Cloudflare → Zero Trust → Networks → Tunnels →
   Create a tunnel → Windows → dán lệnh `cloudflared service install <token mới>`).
2. Trong tunnel: **Public Hostname** → `erp.hussio-vn.com` → `HTTP` → `localhost:3000`.
3. Mở thử `erp.hussio-vn.com` trên điện thoại 4G → ra app. ✅
4. **Máy cũ:** chạy `stop.bat` + gỡ cloudflared cũ → máy cũ được tự do.

> Chi tiết DNS/Access: xem `TRIEN-KHAI-TEN-MIEN.md`.

---

## 3) Quy trình ĐỒNG BỘ code 2 bên (dùng hằng ngày)

GitHub là "điểm gặp" giữa máy phát triển và máy server.

**A. Khi bạn sửa code (máy phát triển — máy bạn + Claude):**
```
git add .
git commit -m "mô tả thay đổi"
git push
```

**B. Trên MÁY SERVER — lấy code mới về:**
- Double-click **`update.bat`** → nó tự `git pull` + cài thư viện nếu cần.
- App đang chạy **chế độ dev** nên **tự nạp lại** code mới sau vài giây.
  (Nếu chưa đổi: chạy `stop.bat` rồi `start.bat`.)

**Quy tắc vàng để không xung đột:**
- Chỉ **sửa code ở MỘT máy** (máy phát triển). Máy server chỉ `update.bat` (kéo về), **không sửa** trực tiếp.
- Trước khi sửa, luôn `git pull` để có bản mới nhất.

---

## 4) Sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `update.bat` báo lỗi "xung đột" | Máy server bị sửa code tay → đừng sửa trên server. Gọi người phát triển. |
| `erp.hussio-vn.com` báo 502 | App máy server chưa chạy (mở `start.bat`) hoặc tunnel chưa HEALTHY. |
| Web vào được nhưng tồn kho trống | Phiên Q-ERP máy server hết hạn → bấm "Đăng nhập Q-ERP" / `npm run qerp:login`. |
| Sửa code rồi mà web chưa đổi | Trên server chạy `update.bat`; nếu vẫn vậy → `stop.bat` rồi `start.bat`. |

---

## Tóm tắt 1 dòng

**Máy server:** cài 1 lần (clone + .env + qerp:login + start.bat + tunnel) → cứ chạy.
**Cập nhật:** bạn `git push` ở máy mình → server bấm `update.bat`. Xong.
