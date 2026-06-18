# Kế hoạch nâng cấp HUSSIO AI COO — Bản tổng (Master Plan)

> **Mục tiêu cuối:** Ban Giám Đốc mở Dashboard/Telegram là biết _điều gì đang xảy ra · cần chú ý gì · nên hành động gì_ — dựa trên **toàn bộ** dữ liệu Q-ERP + Google Sheet + Shopify, với một **bộ não AI (Claude)** suy luận chéo và chủ động cảnh báo.
>
> **Bối cảnh:** Đã so sánh 2 tài khoản Q-ERP — dữ liệu tồn kho giống nhau (1.249 SKU, công ty 1233), nhưng **Mr Hưng có 16 module** vs **TAN chỉ 10**. Đã chuyển sang Mr Hưng làm tài khoản chính (creds ở `backend/.env`). 6 module mở khoá thêm: **Purchase · Settlement · Ads · Tool · GWMS · Finance**, và recon ra **42 API nội bộ `/biz/`** truy cập được.

---

## 0. Hiện trạng (để biết phải vá gì)

| Phần | Hiện trạng | Điểm nghẽn |
| --- | --- | --- |
| **Dữ liệu Q-ERP** | Chỉ quét **1 module: Inventory** (1.249 SKU) | Bỏ phí 15 module / 42 API |
| **Doanh thu** | Đọc **1 file Sheet tổng hợp** (`sheetClient.ts`) | 4 file kênh con + Shopify (Web) chưa đụng |
| **AI** | **1 lần gọi/ngày** tóm tắt (`analysisService.ts`), mặc định Gemini | Không suy luận chéo, không chủ động, không nhớ |
| **Dashboard** | Nhiều tab sẵn (Tồn kho, Phân tích, Advisor, kênh…) | Thiếu 2 tầng giá trị nhất: **Tổng quan KD** & **Tài chính thật** |

Phần khó nhất đã xong: khuôn quét (login Chrome bền + bắt API + replay phân trang) chạy ổn với Inventory; recon xong 42 API. Việc còn lại = **nhân bản khuôn + dựng tầng AI**.

---

## 1. Kiến trúc mục tiêu — 4 tầng

```
TẦNG 4 — BỘ NÃO AI (Claude): chẩn đoán · bất thường · dự báo · mô phỏng · tối ưu · "hành động hôm nay"
              ↓ cảnh báo & quyết định          ↑ dữ liệu
TẦNG 3 — DASHBOARD: Tổng quan KD · Tồn kho · Mua hàng · Tài chính · Kênh & ROAS · Vận hành
              ↑
TẦNG 2 — THU THẬP & LƯU TRỮ: scraper đa-module · snapshot JSON/ngày · đối chiếu Sheet↔ERP · lịch sử ≥90 ngày
              ↑
TẦNG 1 — NGUỒN: Q-ERP (16 module/42 API) · Google Sheet (Cha + 4 kênh) · Shopify (Web)
```

Dữ liệu chảy **LÊN**, quyết định/cảnh báo chảy **XUỐNG** (Telegram + Chat). AI **chỉ nói số đã có trong snapshot** — không bịa.

---

## 2. Nguyên tắc kỹ thuật (đã chứng minh với Inventory)

Mỗi module Q-ERP là trang Vue gọi API nội bộ. Cách quét đã chạy được:
1. Mở trang module bằng Chrome persistent (giữ phiên Mr Hưng, auto-login khi hết hạn).
2. Bắt request POST thật của trang → **replay với headers thật** để phân trang toàn bộ.
3. Lưu snapshot JSON theo ngày → dashboard/Telegram đọc snapshot (không gọi API trả phí).

→ Mở rộng = lặp lại đúng khuôn này cho từng endpoint module mới.

---

## 3. Lộ trình 8 phase (ROI giảm dần — mỗi phase ra giá trị thấy được ngay)

> Triết lý: KHÔNG "gom hết dữ liệu rồi mới làm AI". Mỗi khi có thêm 1 nguồn thật → cắm ngay 1 tool cho Claude. Bộ não lớn dần cùng dữ liệu.

### Phase 0 — Chuyển sang Mr Hưng ✅ (đã/đang xong)
- [x] `.env`: `QERP_USERNAME/PASSWORD` → Mr Hưng.
- [x] Xoá phiên TAN cũ trong `data/qerp-profile` → auto-login lại.
- [ ] Xác nhận quét đủ 1.249 SKU sau khi đổi tài khoản + restart backend.

### Phase 1 — Khung scraper đa-module *(nền tảng)* ✅ CODE XONG
- [x] Tái dùng `autoLoginWithCredentials` + `launchQerpContext` (không đụng scraper tồn kho đang chạy).
- [x] Tạo `lib/qerpModuleScraper.ts` — 2 kiểu quét tái dùng: `interceptEndpoints()` (bắt response endpoint tổng hợp) + `scrapePaginated()` (replay phân trang cho module danh sách Phase 3+) + `saveModuleRaw()`.
- [x] Thêm route theo khuôn `routes/data.ts` (`GET /api/data/business-overview`, `POST /api/data/scrape-overview`).

### Phase 2 — Tab "Tổng quan kinh doanh" ⭐ ✅ CODE XONG · ⏳ chờ chạy thật để chốt ánh xạ trường
Các API `console/*` trả **số tổng hợp 1 phát** (không cần phân trang) → rẻ, nhanh. Đã dựng `lib/qerpConsoleScraper.ts` bắt các endpoint dưới, chuẩn hoá best-effort + lưu `data/qerp-console-raw.json` để soi field:
- [x] Bắt `console/get/profit/data` · `immediately/sale/data` · `ads/analysis/data` · `ranking/shop/data` · `console/get/inventory/data` · `query_backlog` · `*ExceptionStatistics`.
- [x] Frontend: tab **"Tổng Quan KD"** (`BusinessOverviewTab.tsx`) — doanh số hôm nay/cùng kỳ · lãi gộp · ads/ROAS · top shop · tồn đọng + bảng raw để tinh chỉnh.
- [x] AI tool `get_business_overview` (cả Claude tool-use & Gemini upfront).
- [x] Cắm vào `collectAll()` → tự quét mỗi nhịp cron (cùng tồn kho).
- [ ] **Chạy thật 1 lần** (đăng nhập Mr Hưng → "Quét tổng quan") → đọc `qerp-console-raw.json` → chốt tên trường chính xác trong `qerpConsoleScraper.ts` (hiện ánh xạ best-effort theo regex key).

### Phase 3 — Module 🛒 Purchase → nâng cấp Advisor bằng PO thật
- [ ] Quét đơn mua đang về: SKU, SL đặt, ngày về dự kiến, NCC.
- [ ] Ghép `advisorService`: SKU đã có PO đang về → **không gợi ý nhập trùng**; ngày hết hàng chính xác hơn.
- [ ] Lead-time **thực** theo từng NCC (thay `ADVISOR_LEAD_TIME_DAYS` cố định).
- [ ] Tab "Mua hàng" + AI tool `get_purchase_orders`.

### Phase 4 — Module 📈 Finance → P&L thật + đối chiếu
- [ ] Quét doanh thu / COGS / chi phí từ Finance.
- [ ] **Đối chiếu Sheet ↔ ERP** → cảnh báo lệch số; biên lợi nhuận hết "tạm tính".
- [ ] Bổ sung tab Phân tích + AI tool `get_finance_summary`.

### Phase 5 — Vận hành (Orders · Settlement · GWMS)
- [ ] **Orders/Exceptions**: đơn lỗi, giao trễ, ship online lỗi, refund.
- [ ] **Settlement**: công nợ phải trả NCC → cảnh báo tới hạn.
- [ ] **GWMS**: tồn theo vị trí/bin → hỗ trợ kiểm kê.

### Phase 6 — Đào sâu kênh (4 Sheet con + Shopify)
- [ ] Đọc 4 file Sheet kênh (GMV/ROI Shopee·TikTok·Facebook·Web).
- [ ] Web đọc thẳng **Shopify** (connector đã có) thay vì gõ tay vào Sheet.
- [ ] ROAS/GMV thật từng kênh trên dashboard.

### Phase 7 — BỘ NÃO AI ✅ LÕI ĐÃ XONG (chi tiết mục 4)
- [x] `historyService` — chuỗi thời gian + delta SKU từ lịch sử snapshot (nền dự báo/bất thường).
- [x] `categoryClassifier` — suy nhóm hàng từ tên (category Q-ERP rỗng).
- [x] `anomalyService` — phát hiện bất thường z-score (KPI + SKU) bằng CÔNG THỨC.
- [x] `brainService` — chẩn đoán cross-module + "hành động hôm nay" (LLM) → lưu `snapshot.brain`.
- [x] AI tool `detect_anomalies` + `get_history_trend`; endpoint `GET /anomalies`, `GET/POST /brain`.
- [x] Tab **"Bộ Não AI"** (`AiBrainTab.tsx`): chẩn đoán + việc hôm nay + bất thường + theo dõi.
- [x] Nâng `STRATEGY_BRAIN`: kỷ luật chẩn đoán/dự báo/what-if.
- [x] `scenarioService` — mô phỏng WHAT-IF nhập hàng (kịp trước cháy hàng? · vốn cần · trữ đủ mấy ngày) + tool `simulate_purchase` + `GET /api/data/simulate-purchase`.
- [x] Tool `get_channel_dashboard` — AI đọc số 1 kênh (web/shopee/tiktok/facebook) tháng hiện tại.
- [ ] **Còn lại:** `forecastService` (dự báo cầu — chờ đủ 30–60 ngày lịch sử cho đáng tin).

### Phase 8 — Chủ động & tự học
- [x] Telegram: tự đẩy "**việc nên làm hôm nay**" (Bộ não AI, 08:00) + **cảnh báo bất thường** mới (gạn trùng/ngày).
- [ ] Cảnh báo PO trễ về, công nợ tới hạn, lệch số Sheet↔ERP (cần Phase 3/4).
- [ ] **Bộ nhớ kết quả**: lưu khuyến nghị cũ → đối chiếu kết quả ("tuần trước khuyên xả mã X → vốn đọng giảm 12%").

---

## 10. 🔒 Củng cố (review đối kháng đa-tác-nhân) — đã vá

Đã chạy 3 vòng review đa-tác-nhân (Phase 1/2 · Phase 7 · Bảo mật auth), mỗi phát hiện được skeptic xác minh. Bug THẬT đã vá:

**Phase 1/2 (7 bug):**
- **Khoá Chrome dùng chung** (`lib/qerpLock.ts`): chống mở 2 persistent profile đồng thời (cron × nút web) → hết crash SingletonLock; route quét trả **409 khi bận**.
- **`pickNum` thu hẹp + loại trừ**: không lấy nhầm `totalCount`/`refundRate` thành tiền/tỷ suất.
- **Strip `raw`** khỏi snapshot ngày (đỡ phình + nhanh trend); viewer raw đọc file theo yêu cầu.
- **`vndShort(0)`** = "0đ" thay vì "—" (phân biệt thiếu dữ liệu vs bằng 0).

**Phase 7 (12 bug):**
- **Doanh thu ngày-đầu** không còn coi cả GMV tích lũy (~3.87 tỷ) là 1 ngày → hết đầu độc baseline z-score.
- **Output LLM được validate** (đánh số lại priority, ép chuỗi, lọc rỗng) → hết Telegram in "undefined" / key React trùng.
- z-score nền phẳng phát hiện đột biến · delta SKU theo NGÀY lịch · std mẫu (n-1) · bỏ ngày doanh thu 0 khỏi nền.
- **Brain LLM chạy NGOÀI khoá `collecting`** (không chặn nhịp quét) · **mutex ghi snapshot** chống đua read-modify-write.

**Bảo mật auth (10, gồm 1 CRITICAL):**
- 🔴 **AUTH_SECRET không suy từ mật khẩu** nữa (trước: fallback đoán được → forge token). Thiếu secret → sinh ngẫu nhiên/tiến-trình + cảnh báo (fail-safe).
- **Webhook `/sheet-webhook` fail-closed** (503 khi chưa có secret) + so sánh constant-time — trước đây MỞ CÔNG KHAI (ghi snapshot).
- **Rate-limit chặt cho `/auth/login`** (10/phút) chống brute-force.
- **401 giữa chừng → tự đăng xuất + về màn login** (hết kẹt trắng); chat báo đúng "phiên hết hạn".
- TTL token 30→**7 ngày** (giảm hậu quả nếu lộ) · `deploy-online.cjs` gửi đúng tài khoản admin/ceo · `.env.example`+docs cập nhật.

---

## 4. Bộ não AI — "làm điều con người không nghĩ được" (Phase 7)

Con người nhìn từng bảng rời; Claude nhìn **tất cả tầng dữ liệu cùng lúc** và nối tín hiệu. Khi đủ dữ liệu (Phase 2–6), nâng `agentService` với các năng lực:

- **🔍 Chẩn đoán gốc rễ (cross-module):** *"Shopee tụt 18% không do thị trường — 3 SKU chủ lực hết hàng đúng tuần ads tăng 30%, nên ACOS xấu mà doanh số vẫn giảm."* (nối Inventory × Ads × Sales).
- **🚨 Phát hiện bất thường:** so delta ngày với lịch sử → refund tăng vọt, 1 SKU sụp tốc độ bán, COGS lệch Sheet↔ERP.
- **📈 Dự báo nhu cầu:** tốc độ bán + mùa vụ + YoY 2025 → dự báo 30/60 ngày từng SKU → đẩy vào gợi ý nhập.
- **🎲 Mô phỏng kịch bản (what-if):** *"Nhập 500 mã X, lead-time 21 ngày: về kịp mùa? cần bao nhiêu vốn? ảnh hưởng dòng tiền?"*
- **⚖️ Tối ưu phân bổ:** chia ngân sách ads theo ROAS; xếp thứ tự nhập hàng tối ưu trong giới hạn tiền mặt.
- **✅ "Hành động hôm nay":** tổng hợp mọi tín hiệu → danh sách 3–5 việc xếp theo tác động, kèm con số & lý do.

---

## 5. Tối ưu hệ thống — 4 việc nền

1. **Bảng sức khỏe dữ liệu:** mỗi nguồn hiện *lần quét cuối + còn tươi không* → AI không kết luận trên số ôi.
2. **Giữ lịch sử ≥ 90 ngày:** không có lịch sử thì không dự báo/bắt bất thường được (snapshot ngày đã sẵn — đừng xoá sớm).
3. **Quét tuần tự, nhẹ, chống chồng nhịp:** giữ khoá `collecting`, tránh nặng máy & rate-limit khi thêm module.
4. **Bền với đổi giao diện QianYi:** log rõ khi endpoint nội bộ đổi để vá nhanh.

---

## 6. Chiến lược chi phí AI (Gemini vs Claude)

- **Gemini (FREE):** chat thường + tóm tắt hằng ngày (giữ như hiện tại).
- **Claude (trả phí, dùng có chọn lọc):** chẩn đoán, mô phỏng kịch bản, báo cáo chiến lược tuần.
- Tiết kiệm token: **tool-use** (chỉ Claude) + **prompt caching** + tools trả **gọn** (top-list + KPI — đã làm ở `dataTools.ts`).

> **Cần chốt:** ngưỡng nào tự động gọi Claude (vd báo cáo tuần + khi phát hiện bất thường lớn) vs để Gemini.

---

## 7. 🔎 Kết quả khai phá (recon 2026-06-18) — dữ liệu THẬT có sẵn

Đã dò 42 API nội bộ `/biz/` mà Mr Hưng truy cập được. Nhóm giá trị cao (đã tổng hợp sẵn, dễ cào):

| API | Dữ liệu |
| --- | --- |
| `console/get/profit/data` | Doanh thu, lãi gộp, tỷ suất + so cùng kỳ |
| `console/get/immediately/sale/data` | Doanh số hôm nay / hôm qua |
| `console/get/sale/analysis/data` | Phân tích bán: doanh số, hoàn tiền, tỷ lệ refund (theo thời gian) |
| `console/get/immediately/ads/data` · `get/ads/analysis/data` | Chi phí quảng cáo, ACOS/ASO, xu hướng |
| `console/get/ranking/shop/data` | Xếp hạng 12 shop: doanh số·ads·lãi gộp / sàn / quản lý |
| `console/get/inventory/data` | Tổng tồn (available/total + cost) |
| `console/query_backlog` | Tồn đọng: mua hàng · CSKH · thanh toán |
| `console/order/*ExceptionStatistics` | Đơn lỗi: giao trễ, ship online lỗi, refund/trace, gửi WMS lỗi |
| `order/query_finish` (50+), `order/countNum4Tab`, `order/query_count_new` | Đơn hàng thật + đếm theo trạng thái |
| `logistics/list` (9) | Đơn vị vận chuyển |
| `warehouse/getAll` (3 kho) | Danh sách kho (account thấy 3 kho) |

> Khác tồn kho (phải phân trang), endpoint `console/*` trả số tổng hợp 1 phát → làm dashboard rất nhanh.

---

## 8. Bắt đầu từ đâu

**Phase 1 + Phase 2** (khung đa-module → tab "Tổng quan kinh doanh"). Dùng API `console/*` rẻ nhất, cho dashboard giá trị cao nhất, và tạo sẵn "máy đúc" để Phase 3–6 chạy nhanh. Phase 2 xong là đủ doanh thu+ads+lãi để cắm tool Claude đầu tiên — bộ não bắt đầu lớn.

---

## 9. Rủi ro & lưu ý

- Mỗi module phải **dò endpoint API nội bộ** (bắt request từ trang) — đã làm được với Inventory, module khác tương tự nhưng cần khảo sát từng cái.
- Quét **tuần tự, nhẹ nhàng**, tránh nặng máy & rate-limit.
- Phụ thuộc tài khoản Mr Hưng (đã đủ quyền). QianYi đổi giao diện → cần cập nhật selector/endpoint.
- Công cụ recon read-only đã có: `scripts/exploreQerpModules.ts`, `compareQerpAccounts.ts`, `dumpQerpUser.ts`.
