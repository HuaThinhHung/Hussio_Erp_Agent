# HUSSIO ERP Agent — Hướng dẫn sử dụng

App tự lấy số liệu **doanh thu** (Google Sheet) + **tồn kho** (Q-ERP), phân tích và **gửi báo cáo Telegram** mỗi sáng.

---

## 1. Mở app (trên "máy chủ" — 1 máy luôn bật ở văn phòng)

- Bấm đúp vào file **`start.bat`**.
- Lần đầu sẽ tự cài (vài phút). Các lần sau mở rất nhanh.
- Trình duyệt tự mở trang **http://localhost:3000**.
- Cứ để 2 cửa sổ đen ("HUSSIO Backend" / "HUSSIO Frontend") chạy ẩn dưới thanh tác vụ — **đừng tắt** (tắt = app dừng).

> **Muốn app tự chạy mỗi khi mở máy:** bấm đúp **`cai-tu-dong-chay.bat`** (1 lần). Gỡ thì chạy **`go-tu-dong-chay.bat`**.

---

## 🔐 Đăng nhập (mật khẩu chung)

- App có **1 mật khẩu chung** cho cả công ty. Mở web sẽ hiện màn đăng nhập → nhập mật khẩu → vào.
- Phiên đăng nhập **được ghi nhớ trên thiết bị** → lần sau không phải nhập lại. Muốn thoát: bấm **“Đăng xuất”** ở góc dưới sidebar.
- **Đổi mật khẩu:** mở file `backend/.env`, sửa dòng `APP_ACCESS_CODE=...` thành mật khẩu của bạn, rồi chạy lại `stop.bat` + `start.bat`.
  - Mật khẩu mặc định hiện tại: **`hussio2026`** — **hãy đổi ngay** cho an toàn.
  - Để **trống** (`APP_ACCESS_CODE=`) nếu muốn **tắt đăng nhập** (mạng nội bộ tin cậy).

---

## 2. Sếp & nhân viên xem ở đâu?

**Cách 1 — Telegram (dễ nhất, dùng điện thoại):**
- Mỗi **8h sáng** bot tự gửi báo cáo: doanh thu từng kênh, lợi nhuận, tồn kho, vốn đọng, hàng sắp hết.
- Bấm các nút dưới báo cáo để xem riêng: **Facebook · Shopee · TikTok · Website · Kho hàng**.
- Gõ **/report** bất cứ lúc nào để lấy báo cáo mới.

**Cách 2 — Trang web (xem chi tiết):**
- Trên máy chủ: **http://localhost:3000**
- Từ máy/điện thoại khác **trong cùng wifi công ty**: mở **http://（địa-chỉ-IP-máy-chủ):3000**
  (Địa chỉ IP hiện ở bảng thông báo khi chạy `start.bat`, ví dụ `http://192.168.1.50:3000`.)
- Các mục chính:
  - **Tổng Quan**: doanh thu, mục tiêu, lợi nhuận, xu hướng tháng.
  - **Phân Tích Hàng**: hàng bán chạy · cần nhập gấp · vốn đọng · hàng mới.

---

## 3. Khi nào cần bấm nút? (ở mục "Phân Tích Hàng")

Trên cùng trang có thanh trạng thái **Q-ERP**:

- 🟢 **"Q-ERP đã kết nối"** → không cần làm gì. Số liệu tự cập nhật mỗi sáng.
  Muốn lấy số mới ngay: bấm **"Quét ngay"**.
- 🟠 **"Q-ERP chưa kết nối"** → bấm **"Đăng nhập Q-ERP"**:
  1. Một cửa sổ Chrome mở ra **trên máy chủ**.
  2. Đăng nhập tài khoản Q-ERP như bình thường.
  3. Đăng nhập xong **để yên** — app tự nhận và lưu, cửa sổ tự đóng.

> **Lưu ý bình thường:** mỗi lần quét, một cửa sổ Chrome bật lên ~30 giây rồi tự đóng. **Đừng tắt giữa chừng.** (Q-ERP không cho chạy ẩn.)

---

## 4. Ai làm gì?

| Người | Việc |
|------|------|
| **Sếp** | Chỉ đọc báo cáo Telegram hoặc mở web xem. Không cần thao tác gì. |
| **Nhân viên vận hành** | Ở máy chủ: bấm **"Đăng nhập Q-ERP"** khi thấy báo chưa kết nối; bấm **"Quét ngay"** khi cần số liệu mới nhất. |
| **Người cài đặt (1 lần)** | Cài Node.js → chạy `start.bat` → bấm "Đăng nhập Q-ERP" → chạy `cai-tu-dong-chay.bat`. |

---

## 5. Câu hỏi thường gặp

- **Mở web báo "không kết nối được"?** → Kiểm tra máy chủ đã chạy `start.bat` chưa, và máy bạn có cùng wifi công ty không.
- **Báo cáo không có phần tồn kho?** → Vào "Phân Tích Hàng" bấm "Đăng nhập Q-ERP" rồi "Quét ngay".
- **Nút "AI gợi ý nhập hàng" báo lỗi?** → Cần nạp credit Claude tại console.anthropic.com → Billing (phần này dùng AI nên có phí; các phần còn lại miễn phí).
- **Tắt app:** chạy `stop.bat`.
