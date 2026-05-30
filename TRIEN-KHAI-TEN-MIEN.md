# Đưa HUSSIO ERP lên mạng qua tên miền (Cloudflare Tunnel)

Mục tiêu: mở **`q-erp.hussio-vn.com`** ra internet, sếp/nhân viên vào từ bất cứ đâu.
App vẫn **chạy trên máy văn phòng** (nơi có Chrome đăng nhập Q-ERP). Cloudflare Tunnel
làm "đường hầm" an toàn từ máy đó ra tên miền — **không mở cổng router, không cần IP tĩnh**.

> ⚠️ Bước đụng tới DNS/email công ty. Làm theo đúng thứ tự, phần email có cảnh báo riêng.

---

## TL;DR (làm 1 lần)
1. Máy văn phòng: chạy app **chế độ production** → `start-prod.bat`.
2. Đưa `hussio-vn.com` về **Cloudflare** (đổi nameserver) — **giữ nguyên hết bản ghi email/Shopify**.
3. Tạo **Cloudflare Tunnel** → cài `cloudflared` làm dịch vụ trên máy văn phòng.
4. Trỏ **`q-erp.hussio-vn.com` → `http://localhost:3000`**.
5. Bật **Cloudflare Access** (đăng nhập Google `@hussio-vn.com`) cho bảo mật.
6. Giữ máy bật + còn đăng nhập Q-ERP.

---

## Phần 1 — Chạy app chế độ production (máy văn phòng)
Chế độ này nhanh & ổn định hơn `start.bat` (vốn là dev), hợp để chạy lâu dài.

- Bấm đúp **`start-prod.bat`** → nó build rồi chạy ở cổng **3000** (giao diện) + **3001** (backend).
- Lần đầu build hơi lâu (~vài phút). Sau đó mở `http://localhost:3000` kiểm tra OK.
- Nếu build lỗi → cứ dùng tạm **`start.bat`** (chế độ dev), tunnel vẫn chạy được.

> App đã có proxy: chỉ cần đưa **cổng 3000** ra ngoài là đủ cả giao diện + dữ liệu.

---

## Phần 2 — Đưa tên miền về Cloudflare (CẨN THẬN EMAIL)
1. Tạo tài khoản miễn phí tại **cloudflare.com** → **Add a site** → nhập `hussio-vn.com` → chọn **Free**.
2. Cloudflare sẽ **tự quét & nhập** các bản ghi DNS hiện có. **PHẢI kiểm tra đủ**, đặc biệt:
   - **MX** (email Google Workspace) — ví dụ `aspmx.l.google.com`, `alt1...`, v.v. → để **DNS only** (đám mây XÁM).
   - **TXT**: SPF (`v=spf1 include:_spf.google.com ~all`), DKIM (`google._domainkey`), DMARC (`_dmarc`).
   - Bản ghi Shopify: `A @ → 23.227.38.65`, `CNAME www → shops.myshopify.com`.
   - `CNAME khaosat → huathinhhung.github.io` và các `A 185.199.x` (GitHub Pages) nếu đang dùng.
   - **So sánh với danh sách trên Squarespace cho khớp 100%.** Thiếu cái nào → **Add record** thủ công.
3. Cloudflare cho **2 nameserver** (vd `xxx.ns.cloudflare.com`). Vào **Squarespace → Domain → Nameservers** → đổi sang 2 cái này.
4. Đợi kích hoạt (vài phút–vài giờ). Khi Cloudflare báo **Active** là xong.

> 📧 Email chỉ "đứt" nếu thiếu MX/TXT. Nếu đã copy đủ ở bước 2 thì email Google vẫn chạy bình thường.
> Nên làm ngoài giờ cao điểm, và gửi thử 1 email kiểm tra sau khi Active.

---

## Phần 3 — Tạo Cloudflare Tunnel (trên máy văn phòng)
1. Cloudflare dashboard → **Zero Trust** → **Networks → Tunnels** → **Create a tunnel**.
2. Chọn **Cloudflared** → đặt tên `hussio-office` → **Save**.
3. Màn "Install connector": chọn **Windows** → Cloudflare hiện 1 lệnh dạng:
   ```
   cloudflared.exe service install eyJhIjoi....(token rất dài)
   ```
   Mở **CMD bằng quyền Administrator** trên máy văn phòng, dán lệnh đó, Enter.
   → `cloudflared` cài thành **dịch vụ Windows**, **tự chạy mỗi khi mở máy**.
4. Quay lại dashboard, tunnel hiện **HEALTHY** là kết nối OK.

---

## Phần 4 — Trỏ tên miền vào app
Trong tunnel vừa tạo → tab **Public Hostname** → **Add a public hostname**:
- **Subdomain:** `q-erp`
- **Domain:** `hussio-vn.com`
- **Type:** `HTTP`
- **URL:** `localhost:3000`
- **Save**.

Cloudflare tự tạo bản ghi DNS cho `q-erp.hussio-vn.com`. Mở thử trên điện thoại 4G → ra app. ✅

---

## Phần 5 — Bảo mật: Cloudflare Access (đăng nhập Google công ty)
Vì web hiện **doanh thu/lợi nhuận** — bắt buộc khoá lại:
1. Zero Trust → **Access → Applications** → **Add an application** → **Self-hosted**.
2. **Application domain:** `q-erp.hussio-vn.com`.
3. **Policy:** Action **Allow**, Include → **Emails ending in** `@hussio-vn.com`
   (hoặc liệt kê email cụ thể của sếp + nhân viên).
4. Save. → Từ giờ vào `q-erp.hussio-vn.com` phải **đăng nhập Google `@hussio-vn.com`** mới qua.

> Khi đã bật Access, có thể bỏ mật khẩu app: để trống `APP_ACCESS_CODE=` trong `backend/.env`
> (tránh phải đăng nhập 2 lần). Hoặc giữ cả hai cho chắc.

---

## Phần 6 — Giữ chạy 24/7
- **Máy văn phòng luôn bật**; `cloudflared` (dịch vụ) tự lên cùng Windows.
- **App tự chạy khi mở máy:** dùng `cai-tu-dong-chay.bat` (đang trỏ `start.bat` dev).
  Muốn chạy production tự động: tạo shortcut `start-prod.bat` vào thư mục Startup tương tự.
- **Phiên Q-ERP:** thỉnh thoảng vào tab **Phân Tích Hàng → "Đăng nhập Q-ERP"** để gia hạn
  (hết hạn thì app vẫn giữ dữ liệu lần quét tốt gần nhất, không bị trống).

---

## Sự cố thường gặp
| Hiện tượng | Cách xử lý |
|---|---|
| `q-erp...` báo 502/không vào được | App chưa chạy (mở `start-prod.bat`) hoặc tunnel chưa HEALTHY |
| Vào được nhưng **dữ liệu trống** | Backend chưa chạy / phiên Q-ERP hết hạn → bấm "Đăng nhập Q-ERP" rồi "Quét ngay" |
| **Email công ty không nhận được** | Thiếu bản ghi **MX/TXT** trên Cloudflare → thêm lại cho khớp Squarespace |
| Đổi nameserver xong chưa vào được | Đợi DNS lan truyền (tới vài giờ) |

---

## Tóm tắt chi phí & bảo mật
- **Miễn phí** (Cloudflare Free + Tunnel + Access cho nhóm nhỏ).
- **An toàn**: không mở cổng router; chỉ email `@hussio-vn.com` vào được; secret (`.env`, phiên Q-ERP) không lên internet.
