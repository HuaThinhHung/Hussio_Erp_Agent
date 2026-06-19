# Đồng bộ 2 máy + Bàn giao ngữ cảnh (đọc trước khi làm)

> File này dành cho **cả người dùng lẫn Claude (Claude Code) trên máy khác**.
> Mục tiêu: 2 máy luôn cùng code + cùng cấu hình, và Claude ở máy mới hiểu ngay dự án đang ở đâu.

---

## 1. Dự án gồm 2 phần — giữ theo 2 cách khác nhau

| Phần | Là gì | Đồng bộ qua | Ghi chú |
|---|---|---|---|
| **CODE** | `backend/`, `frontend/`, `*.bat`, docs | **GitHub** (private): `github.com/HuaThinhHung/Hussio_Erp_Agent`, nhánh `main` | `git pull` / `git push` |
| **SECRET** | `backend/.env` + `frontend/.env.local` | **File `hussio-env-backup.zip`** (để trên Google Drive cá nhân) | **KHÔNG bao giờ** đưa lên Git |
| **DATA / build** | `node_modules`, `.next`, `dist`, `backend/data/` | **Không đồng bộ** | Tự sinh lại: `npm install`, build, scraper tự quét |

> Vì sao tách? Secret (API key, token Telegram, mật khẩu) **không được vào Git** (lịch sử git là vĩnh viễn). Nên code đi đường Git, secret đi đường zip thủ công.

---

## 2. File `hussio-env-backup.zip` là gì

- Nén sẵn 2 file: `.env` (của **backend**) và `.env.local` (của **frontend**).
- Tạo bằng cách nén `backend/.env` + `frontend/.env.local`. Đặt trên **Google Drive riêng tư**.
- ⚠️ **Chưa mã hóa** → giữ Drive riêng, không tạo link công khai, **xóa khỏi Drive sau khi máy kia lấy xong**.
- Khi đổi `.env` (thêm key, đổi mật khẩu…) → **nén lại + up Drive lại** (vì secret không đi qua Git).

---

## 3. Dựng MÁY MỚI từ đầu (làm 1 lần)

1. Cài **Node.js** + **Git** + **Google Chrome**.
2. Lấy code:
   ```bash
   git clone https://github.com/HuaThinhHung/Hussio_Erp_Agent.git
   cd Hussio_Erp_Agent
   ```
3. Lấy secret: tải `hussio-env-backup.zip` từ Drive → giải nén → chép:
   - `.env`  → vào thư mục **`backend/`**
   - `.env.local` → vào thư mục **`frontend/`**
4. Cài thư viện + trình duyệt scraper:
   ```bash
   cd backend  && npm install && npx playwright install chromium
   cd ../frontend && npm install && cd ..
   ```
5. Đăng nhập Q-ERP (phiên lưu RIÊNG từng máy — không chép qua được):
   ```bash
   cd backend && npm run qerp:login
   ```
6. Chạy: double-click **`start.bat`** → mở `http://localhost:3000`.

---

## 4. Dùng HẰNG NGÀY — giữ 2 máy đồng bộ

- **Quy tắc vàng:** chỉ **sửa code ở MỘT máy** (máy phát triển). Máy kia chỉ kéo về.
- **Máy phát triển** (sau khi sửa):
  ```bash
  git add . && git commit -m "mô tả" && git push
  ```
- **Máy kia:** double-click **`update.bat`** (tự `git pull` + cài thư viện nếu cần). Dev mode tự nạp lại sau vài giây.
- **Trước khi sửa**, luôn `git pull` để có bản mới nhất.
- **Đổi `.env`?** → nén lại zip + up Drive + máy kia tải về thay file (Git không mang secret giúp).

---

## 5. Cho Claude (Claude Code) ở máy mới — đọc kỹ phần này

**Bối cảnh:** Đây là "AI COO" cho HUSSIO (thời trang nam). Lấy **tồn kho Q-ERP** (scrape Playwright, KHÔNG dùng API trả phí) + **doanh thu Google Sheet** (read-only) → dashboard + báo cáo Telegram + chat AI. Kiến trúc đầy đủ: **đọc `CLAUDE.md`** trước tiên.

**Ràng buộc BẮT BUỘC (đừng vi phạm):**
- **Brand:** màu navy `#1B2A41` + nền kem/trắng, font **Inter**, **không glow**, bo góc nhỏ. **Không đổi màu/font.**
- **Google Sheet:** READ-ONLY — không ghi.
- **Secret:** không commit `.env` / token / key lên Git (đã `.gitignore`).
- **Đừng chạy watchdog tự spawn `npm run dev`** — từng gây "respawn storm" sập cụm. Resilience đúng = prod mode + cloudflared service.
- **Server dev thường đã chạy sẵn** (next dev :3000, ts-node-dev :3001) — đừng spawn server thứ 2; sửa code là HMR tự nạp.

**Bản đồ tính năng chính:**
- Bot trả lời sẵn (rule-based, không gọi AI): `frontend/src/lib/botKnowledge.ts` → đấu trong `frontend/src/hooks/useChat.ts`.
- Gợi ý câu hỏi trong chat: `frontend/src/components/chat/SuggestedQuestions.tsx`.
- AI agent (tool-use, đa provider Gemini/Claude): `backend/src/services/agentService.ts` + `backend/src/tools/dataTools.ts` + skill `services/strategyBrain.ts`.
- Telegram bot + báo cáo: `backend/src/lib/telegramBot.ts`.
- Swagger API UI: chạy lên rồi mở `http://localhost:3001/api/docs`.
- Scrape tồn kho / tổng quan KD: `backend/src/lib/qerpScraper.ts`, `qerpConsoleScraper.ts` (khoá chung `qerpLock.ts`).

**Triển khai:** `erp.hussio-vn.com` qua Cloudflare named tunnel → máy server localhost:3000 (cloudflared cài dạng dịch vụ, chạy 24/7). Chi tiết: `HUONG-DAN.md`.

---

## 6. Kiểm tra nhanh đã đồng bộ chưa

```bash
git fetch origin && git status -sb   # thấy "## main...origin/main" + không lệch = OK
```
- Web: `http://localhost:3000` lên màn đăng nhập (admin/ceo).
- Backend: `http://localhost:3001/health` trả `{"status":"ok"}`.
- Tồn kho trống? → vào tab Phân tích hàng → **Đăng nhập Q-ERP** → **Quét ngay**.
