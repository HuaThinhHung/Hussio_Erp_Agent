/**
 * ════════════════════════════════════════════════════════════════
 * BOT TRẢ LỜI SẴN (rule-based) — KHÔNG gọi AI/LLM, trả lời tức thì.
 * ════════════════════════════════════════════════════════════════
 * Ý tưởng: nhiều câu hỏi của Ban Giám Đốc lặp đi lặp lại (chào hỏi, hỏi
 * tồn kho, doanh thu, mã sắp hết…). Thay vì gọi AI (tốn token, chậm), ta:
 *   1. So khớp câu hỏi với một bộ "intent" cài sẵn.
 *   2. Nếu khớp INTENT TĨNH → trả về câu trả lời soạn sẵn (tức thì).
 *   3. Nếu khớp INTENT DỮ LIỆU → gọi đúng endpoint /api/data/* MIỄN PHÍ
 *      (không phải API AI) rồi ghép số liệu vào câu trả lời mẫu.
 *   4. KHÔNG khớp gì → trả null → useChat sẽ fallback sang AI như cũ.
 *
 * Mọi câu trả lời là markdown (ChatMessage tự render bullet/bold).
 */

import {
  getInventoryAnalysis, getInventoryFull, getRevenueLive, getProfitLoss,
  getPurchaseAdvisory, getBusinessOverview, getAnomalies,
  type AnalysisItem, type AdvisorItem,
} from './api';

// ─── Tiện ích ────────────────────────────────────────────────────

/** Bỏ dấu tiếng Việt + thường hoá để so khớp dễ (vd "Sắp Hết" → "sap het"). */
export function normalizeVN(s: string): string {
  return (s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function money(n?: number): string {
  if (n == null || Number.isNaN(n)) return '—';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' tr';
  return Math.round(n).toLocaleString('vi-VN');
}
const num   = (n?: number) => (n ?? 0).toLocaleString('vi-VN');
const days  = (d: number) => (!d || d >= 999 ? '—' : `${Math.round(d)} ngày`);
const short = (s: string, n = 32) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s || '');

/** true nếu câu hỏi (đã normalize) CHỨA bất kỳ từ khoá nào. */
function kw(q: string, ...words: string[]): boolean {
  return words.some((w) => q.includes(w));
}

const NEED_SCRAPE = 'Chưa có số liệu — có thể chưa quét Q-ERP. Vào tab tương ứng, bấm **Đăng nhập Q-ERP** rồi **Quét ngay**.';
const NEED_REVENUE = 'Chưa đọc được doanh thu từ Google Sheet. Thử lại sau giây lát.';

// ─── Câu trả lời lấy số (gọi endpoint dữ liệu miễn phí) ───────────

function listItems(items: (AnalysisItem | AdvisorItem)[], render: (it: any, i: number) => string, max = 6): string {
  if (!items?.length) return '_Không có mã nào trong nhóm này._';
  return items.slice(0, max).map(render).join('\n');
}

async function replyInventory(): Promise<string> {
  const r = await getInventoryAnalysis();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  return [
    `**Tổng quan kho ${d.warehouseCode}**`,
    `- Tổng mã (SKU): **${num(d.totalSkus)}** · tồn khả dụng **${num(d.totalAvailable)}** cái`,
    `- Giá trị tồn: **${money(d.totalStockValue)}đ** · vốn đọng **${money(d.deadStockValue)}đ** (**${d.deadStockPct}%**)`,
    `- Bán chạy **${num(d.hotCount)}** · hàng mới **${num(d.newCount)}** · bán chậm **${num(d.slowCount)}** · sắp hết **${num(d.lowStockCount)}**`,
    '',
    '_Xem chi tiết ở tab **Phân tích hàng**._',
  ].join('\n');
}

async function replyLowStock(): Promise<string> {
  const r = await getPurchaseAdvisory();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  const urgent = d.buyList.filter((i) => i.action === 'BUY_URGENT');
  const list = urgent.length ? urgent : d.buyList;
  if (!list.length) return 'Hiện **không có mã nào nguy cấp**. Kho đang ổn.';
  return [
    `**${num(list.length)} mã cần nhập gấp** (sắp hết nhưng vẫn đang bán):`,
    listItems(list, (it: AdvisorItem, i) =>
      `${i + 1}. **${it.productCode}** — còn ${num(it.availableQty)}, bán ${it.avgDailySales.toFixed(1)}/ngày, ~${days(it.daysLeft)} hết → nên nhập **${num(it.suggestedQty)}**`),
    '',
    '_Chi tiết & xuất CSV ở tab **Gợi ý nhập hàng**._',
  ].join('\n');
}

async function replyRestock(): Promise<string> {
  const r = await getPurchaseAdvisory();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  if (!d.buyList.length) return 'Hiện **chưa cần nhập** mã nào — tồn đang đủ bán.';
  return [
    `**Gợi ý nhập hàng** — ${num(d.kpi.buyCount)} mã, vốn ~**${money(d.kpi.buyValue)}đ**:`,
    listItems(d.buyList, (it: AdvisorItem, i) =>
      `${i + 1}. **${it.productCode}** ${short(it.productName, 26)} → nhập **${num(it.suggestedQty)}** (còn ${num(it.availableQty)}, ~${days(it.daysLeft)})`),
    '',
    '_Tab **Gợi ý nhập hàng** có đầy đủ + nút "AI tư vấn sâu"._',
  ].join('\n');
}

async function replyLiquidate(): Promise<string> {
  const r = await getPurchaseAdvisory();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  if (!d.liquidateList.length) return 'Hiện **không có mã nào nên xả** — vốn đọng trong tầm kiểm soát.';
  return [
    `**Nên xả / giảm giá** — ${num(d.kpi.liquidateCount)} mã, vốn đọng ~**${money(d.kpi.liquidateValue)}đ**:`,
    listItems(d.liquidateList, (it: AdvisorItem, i) =>
      `${i + 1}. **${it.productCode}** ${short(it.productName, 26)} — tồn ${num(it.availableQty)}, đọng ${money(it.stockValue)}đ, tuổi ${num(it.ageDays)}N`),
    '',
    '_Xả để giải phóng vốn — chi tiết ở tab **Gợi ý nhập hàng**._',
  ].join('\n');
}

async function replyDeadStock(): Promise<string> {
  const r = await getInventoryAnalysis();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  return [
    `**Vốn đọng** (hàng bán chậm): **${money(d.deadStockValue)}đ** — chiếm **${d.deadStockPct}%** giá trị tồn (${num(d.slowCount)} mã).`,
    d.deadStock?.length ? '\nMột số mã đọng nhiều nhất:' : '',
    listItems(d.deadStock || [], (it: AnalysisItem, i) =>
      `${i + 1}. **${it.productCode}** ${short(it.productName, 26)} — tồn ${num(it.availableQty)}, đọng ${money(it.stockValue)}đ, tuổi ${num(it.ageDays)}N`),
  ].filter(Boolean).join('\n');
}

async function replyBestSellers(): Promise<string> {
  const r = await getInventoryAnalysis();
  const d = r?.data;
  if (!d) return NEED_SCRAPE;
  if (!d.bestSellers?.length) return 'Chưa đủ dữ liệu bán hàng để xếp hạng mã bán chạy.';
  return [
    '**Hàng bán chạy nhất 30 ngày:**',
    listItems(d.bestSellers, (it: AnalysisItem, i) =>
      `${i + 1}. **${it.productCode}** ${short(it.productName, 26)} — bán ${num(it.sold30)}/30N (${it.avgDailySales.toFixed(1)}/ngày), còn ${num(it.availableQty)}`),
  ].join('\n');
}

async function replyRevenue(): Promise<string> {
  const r = await getRevenueLive();
  const d = r?.data;
  if (!d) return NEED_REVENUE;
  const ch = d.byChannel;
  const rows = ([
    ['Facebook', ch.facebook], ['Shopee', ch.shopee], ['TikTok', ch.tiktok],
    ['Website', ch.web], ['Sỉ', ch.somi ?? 0],
  ] as Array<[string, number]>).sort((a, b) => b[1] - a[1]);
  return [
    `**Doanh thu tháng ${d.month}**`,
    `- Đã đạt: **${money(d.actualGMV)}đ** / mục tiêu ${money(d.targetGMV)}đ (**${d.pctTarget}%**)`,
    '',
    'Theo kênh:',
    ...rows.filter(([, v]) => v > 0).map(([name, v]) => `- ${name}: **${money(v)}đ**`),
    '',
    '_Chi tiết ở tab **Tổng quan**._',
  ].join('\n');
}

async function replyProfit(): Promise<string> {
  const r = await getProfitLoss();
  const d = r?.data;
  if (!d) return NEED_REVENUE;
  const t = d.totals;
  return [
    `**Lời/Lỗ tháng ${d.month}**`,
    `- Doanh thu: **${money(t.revenue)}đ**`,
    `- Giá vốn: ${money(t.cogs)}đ · chi phí bán: ${money(t.sellCost)}đ`,
    `- Lợi nhuận tạm tính: **${money(t.profit)}đ** (biên **${t.marginPct}%**)`,
    '',
    '_Tính từ Google Sheet — tab **Tổng quan**._',
  ].join('\n');
}

async function replyChannels(): Promise<string> {
  const r = await getRevenueLive();
  const d = r?.data;
  if (!d) return NEED_REVENUE;
  const ch = d.byChannel;
  const rows = ([
    ['Facebook', ch.facebook], ['Shopee', ch.shopee], ['TikTok', ch.tiktok],
    ['Website', ch.web], ['Sỉ', ch.somi ?? 0],
  ] as Array<[string, number]>).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((s, [, v]) => s + v, 0) || 1;
  return [
    `**Doanh thu theo kênh — tháng ${d.month}:**`,
    ...rows.map(([name, v]) => `- ${name}: **${money(v)}đ** (${Math.round((v / total) * 100)}%)`),
  ].join('\n');
}

async function replyBusinessToday(): Promise<string> {
  const r = await getBusinessOverview();
  const d = r?.data;
  if (!d) return 'Chưa có tổng quan kinh doanh hôm nay. Vào tab **Tổng quan KD** bấm **Quét tổng quan**.';
  const lines = [`**Tổng quan kinh doanh hôm nay** (Q-ERP):`];
  if (d.revenueToday != null) lines.push(`- Doanh số hôm nay: **${money(d.revenueToday)}đ**${d.revenueChainPct != null ? ` (${d.revenueChainPct > 0 ? '+' : ''}${d.revenueChainPct}% so cùng kỳ)` : ''}`);
  if (d.grossProfit != null) lines.push(`- Lãi gộp: **${money(d.grossProfit)}đ**${d.grossMarginPct != null ? ` (${d.grossMarginPct}%)` : ''}`);
  if (d.adsCost != null) lines.push(`- Chi phí ads: ${money(d.adsCost)}đ${d.roas != null ? ` · ROAS ${d.roas}` : ''}`);
  if (d.shopRanking?.length) {
    const top = d.shopRanking[0];
    lines.push(`- Shop dẫn đầu: **${top.shopName}** (${money(top.sales)}đ)`);
  }
  lines.push('', '_Chi tiết ở tab **Tổng quan KD**._');
  return lines.join('\n');
}

async function replyShops(): Promise<string> {
  const r = await getBusinessOverview();
  const d = r?.data;
  if (!d?.shopRanking?.length) return 'Chưa có dữ liệu xếp hạng shop. Vào tab **Tổng quan KD** bấm **Quét tổng quan**.';
  const top = [...d.shopRanking].sort((a, b) => (b.sales ?? 0) - (a.sales ?? 0)).slice(0, 6);
  return [
    '**Xếp hạng shop theo doanh số:**',
    ...top.map((s, i) => `${i + 1}. **${s.shopName || '—'}** — ${money(s.sales)}đ${s.grossProfit != null ? ` · lãi gộp ${money(s.grossProfit)}` : ''}`),
    '',
    '_Chi tiết ở tab **Tổng quan KD**._',
  ].join('\n');
}

async function replyAnomalies(): Promise<string> {
  const r = await getAnomalies();
  const d = r?.data;
  if (!d) return 'Chưa kiểm tra được bất thường (cần lịch sử quét ≥ 2 ngày).';
  if (!d.length) return 'Hiện **không phát hiện bất thường** đáng kể so với mọi khi.';
  const order = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  const sorted = [...d].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
  return [
    `**${num(d.length)} điểm bất thường** so với lịch sử:`,
    ...sorted.slice(0, 6).map((a, i) => `${i + 1}. ${a.title} — ${short(a.detail, 60)}`),
    '',
    '_Chẩn đoán đầy đủ ở tab **Bộ não AI**._',
  ].join('\n');
}

async function replySkuLookup(raw: string): Promise<string> {
  const q = extractSkuQuery(raw);
  if (!q) return 'Bạn muốn tra mã nào? Ví dụ: _"tồn mã SM001"_ hoặc _"còn bao nhiêu áo sơ mi trắng"_.';
  const r = await getInventoryFull();
  const items = r?.data?.items;
  if (!items?.length) return NEED_SCRAPE;
  const nq = normalizeVN(q);
  const hits = items.filter((it) =>
    normalizeVN(it.productCode).includes(nq) || normalizeVN(it.productName).includes(nq));
  if (!hits.length) return `Không tìm thấy mã/sản phẩm khớp "**${q}**". Thử tab **Tồn kho** để tra cứu.`;
  const totalAvail = hits.reduce((s, it) => s + it.availableQty, 0);
  const totalOnway = hits.reduce((s, it) => s + it.onwayQty, 0);
  return [
    `**Kết quả tra "${q}"** — ${num(hits.length)} biến thể, tồn khả dụng **${num(totalAvail)}** cái${totalOnway > 0 ? ` (+${num(totalOnway)} đang về)` : ''}:`,
    listItems(hits, (it: AnalysisItem, i) =>
      `${i + 1}. **${it.productCode}** ${short([it.color, it.size].filter(Boolean).join(' '), 18)} — còn ${num(it.availableQty)}, bán ${it.avgDailySales.toFixed(1)}/ngày, ~${days(it.daysLeft)}`, 8),
  ].join('\n');
}

/** Rút "mã/tên" cần tra từ câu hỏi: ưu tiên token sau "mã/sku", hoặc token có chữ+số. */
function extractSkuQuery(raw: string): string {
  const m = raw.match(/(?:m[ãa]|sku|m? mã)\s+([^\s,?.]+)/i);
  if (m) return m[1];
  const code = raw.match(/\b[A-Za-z]{1,5}[-_]?\d{3,}\b/);
  if (code) return code[0];
  return '';
}

// ─── Câu trả lời tĩnh (soạn sẵn) ──────────────────────────────────

const HELP = [
  'Tôi là trợ lý **HUSSIO AI Agent** — kho Q-ERP & doanh thu. Tôi trả lời nhanh các câu như:',
  '',
  '**Tồn kho**',
  '- Tồn kho hiện tại thế nào?',
  '- Mã nào sắp hết / cần nhập gấp?',
  '- Vốn đọng đang bao nhiêu / hàng nào bán chậm?',
  '- Tra tồn mã … (vd "tồn mã SM001")',
  '- Hàng bán chạy nhất là gì?',
  '',
  '**Nhập / xả hàng**',
  '- Nên nhập mã nào?',
  '- Nên xả mã nào để giải phóng vốn?',
  '',
  '**Doanh thu**',
  '- Doanh thu tháng này / theo kênh thế nào?',
  '- Lời lỗ (lợi nhuận) ra sao?',
  '- Doanh số hôm nay?',
  '',
  '**Khác**',
  '- Có bất thường gì không?',
  '- Dữ liệu cập nhật khi nào? · Q-ERP là gì?',
  '',
  'Câu phức tạp hơn, tôi sẽ nhờ AI phân tích sâu.',
].join('\n');

const GREETING = [
  'Xin chào! Tôi là trợ lý **HUSSIO AI Agent** — kho Q-ERP & doanh thu của HUSSIO. Bạn cần gì?',
  '',
  'Ví dụ: _Tồn kho thế nào?_ · _Mã nào sắp hết?_ · _Doanh thu các kênh tháng này?_ · _Có bất thường gì không?_',
].join('\n');

// ─── Định nghĩa intent ────────────────────────────────────────────

export interface BotIntent {
  id: string;
  kind: 'static' | 'data';
  test: (q: string) => boolean;
  reply: string | ((raw: string) => Promise<string>);
}

/**
 * THỨ TỰ QUAN TRỌNG: intent cụ thể đặt trước intent chung.
 * Mỗi `test` nhận câu hỏi đã normalize (bỏ dấu, thường).
 */
const INTENTS: BotIntent[] = [
  // ── Xã giao / meta (tĩnh) ──
  { id: 'greeting', kind: 'static',
    // CHỈ coi là chào khi câu RẤT NGẮN (≤3 từ) & mở đầu bằng từ chào — tránh nuốt
    // câu thật như "Chào bạn, mã nào sắp hết?" (phải route sang data-lowstock).
    test: (q) => q.split(' ').length <= 3 &&
      /^(hi|hello|helo|hey|alo|chao|xin chao|yo|good morning|good afternoon)\b/.test(q),
    reply: GREETING },
  { id: 'thanks', kind: 'static',
    test: (q) => kw(q, 'cam on', 'thank', 'thanks', 'tks'),
    reply: 'Rất vui được giúp! Cần gì thêm bạn cứ hỏi.' },
  { id: 'bye', kind: 'static',
    test: (q) => kw(q, 'tam biet', 'bye', 'goodbye', 'hen gap'),
    reply: 'Tạm biệt! Hẹn gặp lại.' },
  { id: 'identity', kind: 'static',
    test: (q) => kw(q, 'ban la ai', 'ban la gi', 'em la ai', 'la ai', 'la con gi', 'la bot', 'co phai bot', 'ten gi', 'gioi thieu'),
    reply: 'Tôi là **HUSSIO AI Agent** — trợ lý điều hành kho Q-ERP & doanh thu của HUSSIO. Tôi đọc dữ liệu thật (tồn kho, doanh thu, gợi ý nhập/xả) và trả lời ngay. Gõ **"giúp gì"** để xem tôi làm được gì.' },
  { id: 'help', kind: 'static',
    test: (q) => kw(q, 'giup gi', 'lam duoc gi', 'giup duoc gi', 'help', 'menu', 'huong dan', 'co the lam', 'chuc nang', 'tinh nang', 'ban biet gi'),
    reply: HELP },

  // ── Kiến thức / FAQ (tĩnh) ──
  { id: 'faq-qerp', kind: 'static',
    test: (q) => kw(q, 'q-erp la gi', 'qerp la gi', 'q erp la gi'),
    reply: 'Q-ERP (QianYi/Glink) là hệ thống quản lý kho hải ngoại HUSSIO đang dùng. Hệ thống này **tự đăng nhập & quét** tồn kho từ Q-ERP mỗi ~2 giờ (không dùng API trả phí), lưu lại theo ngày để hiển thị lên dashboard.' },
  { id: 'faq-update', kind: 'static',
    test: (q) => kw(q, 'cap nhat khi nao', 'bao lau cap nhat', 'bao lau quet', 'khi nao quet', 'du lieu moi khong', 'realtime', 'cap nhat luc nao', 'data co moi'),
    reply: 'Lịch cập nhật tự động (giờ hành chính cả tuần 8–20h):\n- **Tồn kho Q-ERP**: quét mỗi ~2 giờ.\n- **Doanh thu Google Sheet**: đọc mỗi ~30 phút.\n- Báo cáo Telegram: 8h · 12h · 16h · 20h.\n\nMuốn cập nhật ngay: vào tab tương ứng bấm **Quét ngay**.' },
  { id: 'faq-howscrape', kind: 'static',
    test: (q) => kw(q, 'lam sao quet', 'cach quet', 'quet ton kho', 'cach cap nhat', 'lam sao cap nhat', 'dang nhap q-erp', 'dang nhap qerp'),
    reply: 'Cách cập nhật dữ liệu kho:\n1. Vào tab **Phân tích hàng** hoặc **Tồn kho**.\n2. Bấm **Đăng nhập Q-ERP** (chỉ cần 1 lần trên máy chủ — cửa sổ Chrome sẽ mở).\n3. Bấm **Quét ngay**. Sau ~20–30s dashboard cập nhật.' },
  { id: 'faq-deadstock', kind: 'static',
    test: (q) => kw(q, 'von dong la gi', 'hang cham la gi', 'ban cham la gi', 'dead stock'),
    reply: '**Vốn đọng** = tổng giá vốn của hàng **bán chậm/không bán** đang nằm trong kho. Đây là tiền "kẹt" trong hàng tồn — càng cao càng nên xả bớt để xoay vòng vốn. Hỏi _"vốn đọng bao nhiêu"_ để xem số thực tế.' },
  { id: 'faq-tags', kind: 'static',
    test: (q) => kw(q, 'nhan hot', 'tag la gi', 'phan loai', 'hot la gi', 'slow la gi', 'low la gi', 'nhan hang', 'cac nhan'),
    reply: 'Hệ thống tự gán nhãn từng mã theo tốc độ bán & tồn:\n- **Bán chạy (hot)**: bán nhanh, nên giữ hàng.\n- **Hàng mới (new)**: vừa nhập kho gần đây.\n- **Bán chậm (slow)**: tồn lâu, gần như không bán → cân nhắc xả.\n- **Sắp hết (low)**: tồn thấp nhưng vẫn đang bán → cần nhập.\n- **Bình thường (normal)**: còn lại.' },
  { id: 'faq-daysleft', kind: 'static',
    test: (q) => kw(q, 'so ngay ban', 'con ban bao nhieu ngay', 'ngay ban con lai', 'tinh ngay het'),
    reply: '**Số ngày bán còn lại** = tồn khả dụng ÷ tốc độ bán trung bình 30 ngày. Ví dụ còn 60 cái, bán 3 cái/ngày → ~20 ngày nữa hết. Dùng để biết mã nào cần nhập trước.' },
  { id: 'faq-noprice', kind: 'static',
    test: (q) => kw(q, 'gia ban', 'sao khong co gia', 'khong thay gia ban', 'sell price'),
    reply: 'Q-ERP **không cung cấp giá bán** ra (chỉ có giá vốn). Vì vậy dashboard tính theo **giá vốn** (giá trị tồn, vốn đọng). Doanh thu & lời/lỗ lấy từ Google Sheet bán hàng riêng.' },
  { id: 'faq-warehouse', kind: 'static',
    test: (q) => kw(q, 'kho nao', 'ma kho', 'kho gi', 'warehouse'),
    reply: 'Hệ thống đang theo dõi kho chính **HUSSIO_01**. Dữ liệu tồn kho lấy từ tài khoản Q-ERP đang cấu hình trên máy chủ.' },

  // ── Dữ liệu (gọi endpoint /api/data/* miễn phí) ──
  { id: 'data-lowstock', kind: 'data',
    test: (q) => kw(q, 'sap het', 'nhap gap', 'can nhap gap', 'het hang', 'gan het', 'thieu hang', 'nguy cap'),
    reply: replyLowStock },
  { id: 'data-restock', kind: 'data',
    test: (q) => kw(q, 'nen nhap', 'goi y nhap', 'mua hang', 'nhap hang', 'nhap them', 'restock', 'nhap bao nhieu'),
    reply: replyRestock },
  { id: 'data-liquidate', kind: 'data',
    test: (q) => kw(q, 'nen xa', 'xa hang', 'giam gia', 'giai phong von', 'thanh ly', 'xa kho'),
    reply: replyLiquidate },
  { id: 'data-deadstock', kind: 'data',
    test: (q) => kw(q, 'von dong', 'ban cham', 'ton dong', 'hang e', 'hang ton lau', 'dong von'),
    reply: replyDeadStock },
  { id: 'data-bestsellers', kind: 'data',
    test: (q) => kw(q, 'ban chay', 'top ban', 'hang hot', 'ban tot', 'ban nhieu nhat', 'top san pham'),
    reply: replyBestSellers },
  { id: 'data-channels', kind: 'data',
    test: (q) => kw(q, 'cac kenh', 'theo kenh', 'tung kenh', 'kenh nao', 'kenh ban'),
    reply: replyChannels },
  { id: 'data-profit', kind: 'data',
    test: (q) => kw(q, 'loi lo', 'loi nhuan', 'lai gop', 'bien loi nhuan', 'lai rong', 'lo khong', 'co lai'),
    reply: replyProfit },
  { id: 'data-shops', kind: 'data',
    test: (q) => kw(q, 'xep hang shop', 'shop nao', 'top shop', 'shop ban tot', 'shop tot nhat', 'shop manh'),
    reply: replyShops },
  { id: 'data-business-today', kind: 'data',
    test: (q) => kw(q, 'hom nay', 'doanh so hom nay', 'tong quan kinh doanh', 'kinh doanh hom nay', 'ban hom nay', 'roas', 'chi phi ads', 'quang cao'),
    reply: replyBusinessToday },
  { id: 'data-revenue', kind: 'data',
    test: (q) => kw(q, 'doanh thu', 'doanh so', 'ban duoc bao nhieu', 'thu bao nhieu', 'gmv', 'muc tieu thang'),
    reply: replyRevenue },
  { id: 'data-anomaly', kind: 'data',
    test: (q) => kw(q, 'bat thuong', 'co gi la', 'canh bao', 'co van de gi', 'bat ngo', 'khac thuong', 'co gi bat thuong'),
    reply: replyAnomalies },
  { id: 'data-sku', kind: 'data',
    test: (q) => (kw(q, 'tra ma', 'tra cuu', 'tim ma', 'ton ma', 'con bao nhieu', 'ton bao nhieu', 'con may cai', 'ton kho ma') || /\b[a-z]{1,5}[-_]?\d{3,}\b/.test(q)),
    reply: replySkuLookup },
  { id: 'data-inventory', kind: 'data',
    test: (q) => kw(q, 'ton kho', 'tinh hinh kho', 'tong quan kho', 'kho the nao', 'tong ton', 'gia tri ton', 'bao nhieu sku', 'bao nhieu ma', 'so luong ton'),
    reply: replyInventory },
];

// ─── API công khai ────────────────────────────────────────────────

/** Tìm intent khớp câu hỏi. Trả null nếu không có (→ fallback AI). */
export function matchBotIntent(raw: string): BotIntent | null {
  const q = normalizeVN(raw);
  if (!q) return null;
  return INTENTS.find((it) => {
    try { return it.test(q); } catch { return false; }
  }) || null;
}

/** Chạy intent → ra câu trả lời (markdown). Tự bắt lỗi mạng. */
export async function runBotIntent(intent: BotIntent, raw: string): Promise<string> {
  try {
    return typeof intent.reply === 'function' ? await intent.reply(raw) : intent.reply;
  } catch {
    return 'Xin lỗi, chưa lấy được dữ liệu lúc này. Bạn thử lại sau giây lát nhé.';
  }
}

/** Tiện dụng cho useChat: vừa khớp vừa chạy. Trả null nếu không khớp. */
export async function tryBotAnswer(raw: string): Promise<string | null> {
  const intent = matchBotIntent(raw);
  if (!intent) return null;
  return runBotIntent(intent, raw);
}
