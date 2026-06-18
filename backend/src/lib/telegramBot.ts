import axios from 'axios';
import { runAgent } from '../services/agentService';
import { fetchRevenue, computeProfitLoss } from './sheetClient';
import { getLatestInventorySnapshot } from '../services/storageService';
import { buildPurchaseAdvisory } from '../services/advisorService';
import { ChatMessage, MessageRole } from '../types';
import { logger } from './logger';

/** 3.87 tỷ · 469 tr · 21.051.300đ */
function fmtShort(n: number): string {
  if (!n) return '0đ';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + ' tr';
  return n.toLocaleString('vi-VN') + 'đ';
}

// ─── Config ──────────────────────────────────────────────────
const TOKEN        = process.env.TELEGRAM_BOT_TOKEN;
// Cho phép NHIỀU chat: TELEGRAM_CHAT_ID có thể là danh sách ngăn cách dấu phẩy
// (vd: "123456789,-1001234567890" = chat riêng + nhóm). Trống = cho phép mọi chat.
const AUTH_CHAT_IDS = (process.env.TELEGRAM_CHAT_ID || '')
  .split(',').map((s) => Number(s.trim())).filter((n) => !isNaN(n) && n !== 0);
const TELEGRAM_API  = `https://api.telegram.org/bot${TOKEN}`;
let   botUsername   = '';   // điền sau getMe — để bỏ @mention trong nhóm

function isAuthed(chatId: number): boolean {
  return AUTH_CHAT_IDS.length === 0 || AUTH_CHAT_IDS.includes(chatId);
}

// Per-chat conversation history (capped at 20 messages)
const histories = new Map<number, ChatMessage[]>();

let offset  = 0;
let running = false;

// ─── Telegram API helpers ────────────────────────────────────

async function callTg(method: string, data?: object): Promise<unknown> {
  const res = await axios.post(`${TELEGRAM_API}/${method}`, data, { timeout: 35_000 });
  return res.data;
}

async function sendTyping(chatId: number) {
  await callTg('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => {});
}

async function sendReply(chatId: number, text: string) {
  const MAX    = 4000;
  const chunks = text.match(new RegExp(`.{1,${MAX}}`, 'gs')) ?? [text];
  for (const chunk of chunks) {
    await callTg('sendMessage', { chat_id: chatId, text: chunk, parse_mode: 'Markdown' })
      .catch(() => callTg('sendMessage', { chat_id: chatId, text: chunk }).catch(() => {}));
  }
}

// ─── Direct Q-ERP report (không cần Claude API) ──────────────

export type ReportSession = 'morning' | 'midday' | 'afternoon' | 'evening' | 'manual';

const SESSION_HEADER: Record<ReportSession, string> = {
  morning:   '☀️ *BÁO CÁO ĐẦU NGÀY — HUSSIO*',
  midday:    '🌤️ *CẬP NHẬT GIỮA NGÀY — HUSSIO*',
  afternoon: '🌇 *CẬP NHẬT BUỔI CHIỀU — HUSSIO*',
  evening:   '🌙 *TỔNG KẾT CUỐI NGÀY — HUSSIO*',
  manual:    '📊 *BÁO CÁO HUSSIO*',
};

/** Tên gọn cho 1 SKU (bỏ ký tự dễ vỡ Markdown, cắt nếu quá dài) */
function skuLabel(i: any): string {
  let name = String(i?.productName || '').replace(/[*_`\[\]]/g, '').trim();
  if (!name) name = [i?.color, i?.size].filter(Boolean).join(' ');
  if (name.length > 36) name = name.slice(0, 35) + '…';
  return name;
}

/** Cắt text dài thành nhiều tin ≤ limit ký tự, cắt ở ranh giới dòng (Telegram giới hạn 4096) */
function splitForTelegram(text: string, limit = 3900): string[] {
  const out: string[] = [];
  let cur = '';
  for (const ln of text.split('\n')) {
    if (cur && cur.length + ln.length + 1 > limit) { out.push(cur); cur = ''; }
    cur += (cur ? '\n' : '') + ln;
  }
  if (cur) out.push(cur);
  return out.length ? out : [text];
}

async function buildDirectReport(session: ReportSession = 'manual'): Promise<string> {
  const today    = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const time     = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
  const monthNum = parseInt(today.split('-')[1], 10);

  // Lấy 3 nguồn SONG SONG — lỗi nguồn nào thì bỏ khối đó, không chặn cả báo cáo
  const [revR, plR, snapR] = await Promise.allSettled([
    fetchRevenue(),
    computeProfitLoss({ monthNum }),
    getLatestInventorySnapshot(),
  ]);
  const rev  = revR.status  === 'fulfilled' ? revR.value : null;
  const pl   = plR.status   === 'fulfilled' ? plR.value  : null;
  const snap = snapR.status === 'fulfilled' ? snapR.value : null;
  const inv  = snap?.inventory ?? null;

  const revIcon = (p: number) => (p >= 90 ? '🟢' : p >= 70 ? '🟠' : '🔴');
  const lines: string[] = [`${SESSION_HEADER[session]}`, `🗓 ${today} · ${time}`, ``];

  // ── TL;DR: điểm cần chú ý nhất (1 dòng cho sếp) ──
  const tldr: string[] = [];
  if (rev) tldr.push(`${revIcon(rev.pctTarget)} ${rev.pctTarget}% mục tiêu`);
  if (inv) tldr.push(`${inv.lowStockCount > 0 ? '⚠️' : '✅'} ${inv.lowStockCount} mã sắp hết`);
  if (inv) tldr.push(`💸 đọng ${fmtShort(inv.deadStockValue)}`);
  if (tldr.length) lines.push(`*Cần chú ý:* ${tldr.join('  ·  ')}`, ``);

  // ── Doanh thu ──
  if (rev) {
    lines.push(`💰 *DOANH THU THÁNG*`);
    lines.push(`${fmtShort(rev.actualGMV)} / ${fmtShort(rev.targetGMV)} — ${revIcon(rev.pctTarget)} *${rev.pctTarget}%*`);
    lines.push(`   FB ${fmtShort(rev.byChannel.facebook)} · Shopee ${fmtShort(rev.byChannel.shopee)} · TikTok ${fmtShort(rev.byChannel.tiktok)}`);
    lines.push(`   Web ${fmtShort(rev.byChannel.web)} · Sỉ ${fmtShort(rev.byChannel.somi ?? 0)}`);
  } else {
    lines.push(`💰 *DOANH THU:* _lỗi đọc Google Sheet_`);
  }
  lines.push(``);

  // ── Lợi nhuận tạm tính ──
  if (pl) {
    lines.push(`📊 *LỢI NHUẬN TẠM TÍNH*`);
    lines.push(`${pl.totals.profit >= 0 ? '🟢' : '🔴'} ${fmtShort(pl.totals.profit)} · biên *${pl.totals.marginPct}%*`);
    lines.push(``);
  }

  // ── Tồn kho ──
  if (inv) {
    const deadPct = inv.totalStockValue > 0 ? Math.round((inv.deadStockValue / inv.totalStockValue) * 100) : 0;
    const scraped = snap?.scrapedAt
      ? new Date(snap.scrapedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
      : 'N/A';
    lines.push(`📦 *TỒN KHO* _(cập nhật ${scraped})_`);
    lines.push(`${inv.totalSkus} SKU · ${fmtShort(inv.totalStockValue)}`);
    lines.push(`🔥 ${inv.hotCount} bán chạy · 🆕 ${inv.newCount} mới · 🧊 ${inv.slowCount} chậm · ⚠️ ${inv.lowStockCount} sắp hết`);
    lines.push(`💸 Vốn đọng ${fmtShort(inv.deadStockValue)} (${deadPct}%)`);

    const items = inv.items ?? [];
    // CẦN NHẬP GẤP — đầy đủ mã sắp hết (ưu tiên cạn nhất)
    const low = items
      .filter((i) => i.tag === 'low')
      .sort((a, b) => (a.availableQty - b.availableQty) || ((a.daysLeft ?? 0) - (b.daysLeft ?? 0)));
    if (low.length) {
      lines.push(``, `🛒 *CẦN NHẬP GẤP — ${low.length} mã*`);
      low.forEach((i) => {
        const u = i.availableQty <= 0 ? '🔴' : (i.daysLeft ?? 0) <= 3 ? '🟠' : '🟡';
        const d = i.daysLeft && i.daysLeft < 999 ? ` ·~${Math.round(i.daysLeft)}N` : '';
        lines.push(`${u} \`${i.productCode}\` ${skuLabel(i)} — còn *${i.availableQty}*${d}`);
      });
    }
    // NÊN XẢ — top theo vốn đọng
    const dead = items
      .filter((i) => i.tag === 'slow')
      .sort((a, b) => (b.stockValue ?? 0) - (a.stockValue ?? 0))
      .slice(0, 15);
    if (dead.length) {
      lines.push(``, `🧊 *NÊN XẢ — top ${dead.length} theo vốn đọng*`);
      dead.forEach((i) => {
        const age = i.ageDays ? ` ·${i.ageDays}N` : '';
        lines.push(`• \`${i.productCode}\` ${skuLabel(i)} — *${i.availableQty}* cái · ${fmtShort(i.stockValue ?? 0)}${age}`);
      });
    }
  } else {
    lines.push(`📦 *TỒN KHO:* _chưa có dữ liệu — quét Q-ERP trước_`);
  }

  lines.push(``, `_HUSSIO ERP Agent · doanh thu (Sheet) + tồn kho (Q-ERP)_`);
  return lines.join('\n');
}

// ─── Nút bấm theo kênh bán hàng (inline keyboard) ────────────

type ChannelKey = 'facebook' | 'shopee' | 'tiktok' | 'web';
const CHANNEL_LABEL: Record<ChannelKey, string> = {
  facebook: 'Facebook', shopee: 'Shopee', tiktok: 'TikTok', web: 'Website',
};

/** Bộ nút cố định gắn dưới mỗi báo cáo */
const REPORT_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '📘 Facebook', callback_data: 'ch:facebook' },
      { text: '🛒 Shopee',   callback_data: 'ch:shopee' },
    ],
    [
      { text: '🎵 TikTok',   callback_data: 'ch:tiktok' },
      { text: '🌐 Website',  callback_data: 'ch:web' },
    ],
    [
      { text: '📊 Tổng quan', callback_data: 'report:all' },
      { text: '📦 Kho hàng',  callback_data: 'report:inventory' },
    ],
  ],
};

/** Gửi tin kèm bộ nút (fallback không Markdown nếu lỗi) */
async function sendWithKeyboard(chatId: number, text: string, keyboard: object = REPORT_KEYBOARD) {
  await callTg('sendMessage', { chat_id: chatId, text, parse_mode: 'Markdown', reply_markup: keyboard })
    .catch(() => callTg('sendMessage', { chat_id: chatId, text, reply_markup: keyboard }).catch(() => {}));
}

/** Báo cáo riêng 1 kênh bán hàng (doanh thu + % chiếm + lời/lỗ) */
async function buildChannelReport(channel: ChannelKey): Promise<string> {
  const today    = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const monthNum = parseInt(today.split('-')[1], 10);
  const label    = CHANNEL_LABEL[channel];
  const lines: string[] = [`📈 *KÊNH ${label.toUpperCase()}* — ${today}`, ``];

  try {
    const rev   = await fetchRevenue();
    const total = rev.byChannel.facebook + rev.byChannel.shopee + rev.byChannel.tiktok + rev.byChannel.web + (rev.byChannel.somi || 0);
    const val   = rev.byChannel[channel] ?? 0;
    const share = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
    lines.push(`💰 *Doanh thu:* ${fmtShort(val)}`);
    lines.push(`📊 Chiếm *${share}%* tổng doanh thu tháng`);

    // Lời/lỗ (chỉ FB/Shopee/TikTok có tỷ lệ chi phí trong sheet)
    const pl = await computeProfitLoss({ monthNum });
    const c  = pl.channels.find((x) => x.channel.toLowerCase() === label.toLowerCase());
    if (c) {
      const icon = c.profit >= 0 ? '🟢' : '🔴';
      lines.push(``);
      lines.push(`Giá vốn: ${fmtShort(c.cogs)}`);
      lines.push(`Chi phí bán hàng: ${fmtShort(c.sellCost)}`);
      lines.push(`${icon} *Lợi nhuận:* ${fmtShort(c.profit)} (biên *${c.marginPct}%*)`);
    } else {
      lines.push(``);
      lines.push(`_Kênh này chưa có tỷ lệ chi phí trong sheet để tính lời/lỗ._`);
    }
  } catch {
    lines.push(`_Lỗi đọc dữ liệu Google Sheet._`);
  }

  lines.push(``);
  lines.push(`_Chọn kênh khác bên dưới_ 👇`);
  return lines.join('\n');
}

/** Báo cáo phân loại tồn kho Q-ERP (hot / mới / chậm + vốn đọng + cần nhập gấp) */
async function buildInventoryReport(): Promise<string> {
  const snap = await getLatestInventorySnapshot();
  if (!snap?.inventory) {
    return '📦 *KHO HÀNG Q-ERP*\n\n_Chưa có dữ liệu tồn kho. Cần quét Q-ERP trước (npm run qerp:scrape)._';
  }
  const inv     = snap.inventory;
  const items   = inv.items ?? [];
  const deadPct = inv.totalStockValue > 0 ? Math.round((inv.deadStockValue / inv.totalStockValue) * 100) : 0;
  const upd     = new Date(snap.scrapedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  const low  = items.filter((i) => i.tag === 'low').sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0)).slice(0, 6);
  const hot  = items.filter((i) => i.tag === 'hot').sort((a, b) => (b.sold30 ?? 0) - (a.sold30 ?? 0)).slice(0, 6);
  const dead = items.filter((i) => i.tag === 'slow').sort((a, b) => (b.stockValue ?? 0) - (a.stockValue ?? 0)).slice(0, 6);

  const lines: string[] = [
    `📦 *KHO HÀNG Q-ERP* — ${inv.totalSkus} mã`,
    `Giá trị tồn: *${fmtShort(inv.totalStockValue)}* · ${inv.totalAvailable.toLocaleString('vi-VN')} cái khả dụng`,
    ``,
    `🔥 Bán chạy *${inv.hotCount}* · 🆕 Mới *${inv.newCount}* · 🧊 Chậm *${inv.slowCount}* · ⚠️ Sắp hết *${inv.lowStockCount}*`,
    `💸 Vốn đọng: *${fmtShort(inv.deadStockValue)}* (${deadPct}% giá trị tồn)`,
  ];
  if (low.length) {
    lines.push(``, `⚠️ *Cần nhập gấp:*`);
    low.forEach((i) => lines.push(`• \`${i.productCode}\` — còn ${i.availableQty}, bán ${i.sold30 ?? 0}/30N`));
  }
  if (hot.length) {
    lines.push(``, `🔥 *Bán chạy nhất:*`);
    hot.forEach((i) => lines.push(`• \`${i.productCode}\` — ${i.sold30 ?? 0}/30N, còn ${i.availableQty}`));
  }
  if (dead.length) {
    lines.push(``, `🧊 *Vốn đọng nhiều nhất:*`);
    dead.forEach((i) => lines.push(`• \`${i.productCode}\` — ${fmtShort(i.stockValue ?? 0)} (${i.availableQty} cái)`));
  }

  // Gợi ý nhập hàng (tính bằng công thức, không cần AI)
  try {
    const adv = await buildPurchaseAdvisory();
    if (adv && adv.buyList.length) {
      lines.push(``, `🛒 *Gợi ý nhập (vốn ~${fmtShort(adv.kpi.buyValue)}):*`);
      adv.buyList.slice(0, 6).forEach((i) =>
        lines.push(`• \`${i.productCode}\` — nhập *${i.suggestedQty}* cái (bán ${i.avgDailySales.toFixed(1)}/ngày)`)
      );
    }
  } catch { /* bỏ qua nếu chưa có dữ liệu */ }

  lines.push(``, `_Cập nhật ${upd} · Q-ERP_`);
  return lines.join('\n');
}

/** Tra tồn kho 1 SKU theo mã/tên (KHÔNG cần AI). Dùng cho lệnh /ton <mã> */
async function buildSkuLookup(query: string): Promise<string> {
  const snap  = await getLatestInventorySnapshot();
  const items = snap?.inventory?.items ?? [];
  if (!items.length) return '📦 Chưa có dữ liệu tồn kho. Vào web bấm *Quét ngay* (hoặc *Đăng nhập Q-ERP*).';

  const q     = query.toLowerCase();
  const exact = items.filter((i) => i.productCode.toLowerCase() === q);
  const found = (exact.length ? exact : items.filter(
    (i) => i.productCode.toLowerCase().includes(q) || (i.productName ?? '').toLowerCase().includes(q)
  )).slice(0, 8);

  if (!found.length) return `🔎 Không tìm thấy mã/sản phẩm khớp "*${query}*".`;

  const lines: string[] = [`📦 *Tồn kho khớp "${query}"* (${found.length} mã):`, ``];
  for (const i of found) {
    const days = i.daysLeft && i.daysLeft < 999 ? ` · còn ~${Math.round(i.daysLeft)} ngày` : '';
    const onway = i.onwayQty ? ` · đang về ${i.onwayQty}` : '';
    lines.push(`*${i.productCode}* — ${i.productName}`);
    lines.push(`   Tồn *${i.totalQty}* · khả dụng *${i.availableQty}*${onway} · bán ${(i.avgDailySales ?? 0).toFixed(1)}/ngày${days}`);
  }
  return lines.join('\n');
}

// ─── Message handler ─────────────────────────────────────────

async function handleMessage(chatId: number, userText: string) {
  await sendTyping(chatId);
  const typingInterval = setInterval(() => sendTyping(chatId), 4_000);

  const history = histories.get(chatId) ?? [];

  try {
    const { reply } = await runAgent(userText, history);
    clearInterval(typingInterval);

    // Fix TypeScript: explicitly type role as MessageRole
    const newHistory: ChatMessage[] = [
      ...history,
      { role: 'user' as MessageRole,      content: userText },
      { role: 'assistant' as MessageRole, content: reply    },
    ].slice(-20);

    histories.set(chatId, newHistory);
    await sendReply(chatId, reply);
  } catch (err) {
    clearInterval(typingInterval);
    logger.error('[Telegram] Agent error:', err);
    await sendReply(chatId, '❌ Lỗi khi xử lý yêu cầu. Vui lòng thử lại sau.\n\nGõ /report để xem báo cáo nhanh (không cần AI).');
  }
}

// ─── Long-polling loop ────────────────────────────────────────

type TgUpdate = {
  update_id: number;
  message?: { chat: { id: number; type?: string }; text?: string };
  callback_query?: {
    id: string;
    data?: string;
    message?: { chat: { id: number } };
  };
};

async function pollLoop() {
  while (running) {
    try {
      const res = await callTg('getUpdates', { offset, timeout: 30 }) as {
        ok: boolean;
        result: TgUpdate[];
      };

      for (const update of (res?.result ?? [])) {
        offset = update.update_id + 1;

        // ── Bấm nút (callback_query) ─────────────────────────
        const cb = update.callback_query;
        if (cb) {
          await callTg('answerCallbackQuery', { callback_query_id: cb.id }).catch(() => {});
          const cbChatId = cb.message?.chat?.id;
          const data     = cb.data ?? '';
          if (!cbChatId) continue;
          if (!isAuthed(cbChatId)) continue;
          try {
            if (data.startsWith('ch:')) {
              const ch = data.slice(3) as ChannelKey;
              await sendWithKeyboard(cbChatId, await buildChannelReport(ch));
            } else if (data === 'report:inventory') {
              await sendWithKeyboard(cbChatId, await buildInventoryReport());
            } else if (data === 'report:all') {
              await sendWithKeyboard(cbChatId, await buildDirectReport());
            }
          } catch (err) {
            logger.error('[Telegram] callback error:', err);
          }
          continue;
        }

        const msg = update.message;
        if (!msg?.text) continue;

        const chatId = msg.chat.id;
        const text   = msg.text.trim();
        const cmd    = text.split(/\s+/)[0].split('@')[0].toLowerCase(); // /report@bot → /report

        // ── /id — lấy Chat ID (để thêm nhóm vào TELEGRAM_CHAT_ID). Hoạt động ở MỌI chat ──
        if (cmd === '/id') {
          await sendReply(chatId,
            `🆔 *Chat ID:* \`${chatId}\`\n` +
            `Loại: ${msg.chat.type ?? '?'}\n\n` +
            `Thêm ID này vào \`TELEGRAM_CHAT_ID\` (file backend/.env, ngăn cách bằng dấu phẩy) rồi khởi động lại backend để bot hoạt động ở đây.`
          );
          continue;
        }

        // ── Built-in commands ────────────────────────────────
        if (cmd === '/start') {
          await sendReply(chatId,
            '👋 *HUSSIO ERP Agent*\n\n' +
            'Trợ lý kho Q-ERP & doanh thu. Tôi giúp anh/chị:\n' +
            '📦 Xem tồn kho · mã sắp hết · vốn đọng\n' +
            '🛒 Gợi ý nên *nhập* / nên *xả* mã nào\n' +
            '💰 Doanh thu & lời/lỗ theo từng kênh\n' +
            '🔎 Chẩn đoán bất thường so với mọi khi\n\n' +
            '*Lệnh:*\n' +
            '• /report — Báo cáo nhanh + nút xem từng kênh\n' +
            '• /ton <mã> — Tra tồn 1 sản phẩm (vd: /ton 428-1)\n' +
            '• /clear — Xoá lịch sử trò chuyện\n' +
            '• /id — Lấy Chat ID của khung chat này\n\n' +
            '💡 Trong báo cáo có nút *Facebook · Shopee · TikTok · Website · Kho hàng* — bấm để xem riêng.\n\n' +
            '_Hoặc hỏi tự nhiên bằng tiếng Việt — vd "mã nào sắp hết?", "doanh thu tháng này?"_ 🇻🇳'
          );
          continue;
        }

        if (cmd === '/clear') {
          histories.delete(chatId);
          await sendReply(chatId, '✅ Đã xoá lịch sử cuộc trò chuyện.');
          continue;
        }

        // /report — gửi báo cáo trực tiếp KHÔNG cần Claude API
        if (cmd === '/report') {
          await sendTyping(chatId);
          try {
            await sendWithKeyboard(chatId, await buildDirectReport());
          } catch (err) {
            await sendReply(chatId, '❌ Không thể tạo báo cáo. Kiểm tra lại credentials trong .env');
          }
          continue;
        }

        // /ton <mã> — tra tồn kho 1 SKU (KHÔNG cần AI/credit, chạy ngay trong nhóm). vd: /ton 428-1
        if (cmd === '/ton' || cmd === '/sku' || cmd === '/tonkho') {
          const q = text.replace(/^\/\S+\s*/, '').trim();
          if (!q) { await sendReply(chatId, 'Cú pháp: `/ton <mã>` — ví dụ: `/ton 428-1`'); continue; }
          await sendReply(chatId, await buildSkuLookup(q));
          continue;
        }

        // Chat chưa được cấp phép → bỏ qua (gõ /id trong chat đó để lấy ID thêm vào .env)
        if (!isAuthed(chatId)) {
          logger.warn(`[Telegram] Bỏ qua tin từ chat chưa cấp phép ${chatId} (loại ${msg.chat.type ?? '?'}). Gõ /id trong chat đó để lấy ID.`);
          continue;
        }

        // Trong nhóm: bỏ @mention bot khỏi câu hỏi
        let question = text;
        if (botUsername) question = question.replace(new RegExp('@' + botUsername, 'ig'), '').trim();
        // Chỉ @bot mà không có nội dung → chào nhẹ (tránh đưa chuỗi rỗng cho AI)
        if (!question) {
          await sendReply(chatId, 'Dạ em đây 👋 Anh hỏi gì về kho / doanh thu, hoặc gõ /report để xem báo cáo nhanh ạ.');
          continue;
        }

        // Fire-and-forget (non-blocking)
        handleMessage(chatId, question).catch(err =>
          logger.error('[Telegram] Unhandled error in handleMessage:', err)
        );
      }
    } catch (err: unknown) {
      const e = err as { code?: string; message?: string };
      if (e?.code !== 'ECONNABORTED') {
        logger.error('[Telegram] Polling error:', e?.message);
      }
      await new Promise(r => setTimeout(r, 5_000));
    }
  }
}

// ─── Public API ───────────────────────────────────────────────

export function startTelegramBot(): void {
  if (!TOKEN) {
    logger.info('[Telegram] TOKEN chưa cấu hình, bỏ qua polling.');
    return;
  }
  running = true;
  // Lấy @username để bỏ mention trong nhóm
  callTg('getMe').then((r) => {
    const u = (r as { result?: { username?: string } })?.result?.username;
    if (u) { botUsername = u; logger.info(`[Telegram] Bot @${u} sẵn sàng.`); }
  }).catch(() => {});
  const scope = AUTH_CHAT_IDS.length ? `${AUTH_CHAT_IDS.length} chat được cấp phép` : 'MỌI chat (chưa giới hạn — nên đặt TELEGRAM_CHAT_ID)';
  logger.info(`[Telegram] 🤖 Bot polling bắt đầu — ${scope}.`);
  pollLoop().catch(err => logger.error('[Telegram] Fatal polling error:', err));
}

export function stopTelegramBot(): void {
  running = false;
  logger.info('[Telegram] Bot polling dừng.');
}

/** Gửi báo cáo trực tiếp tới TẤT CẢ chat được cấp phép (scheduler / frontend trigger) */
export async function sendDirectReport(session: ReportSession = 'manual'): Promise<void> {
  if (!TOKEN || AUTH_CHAT_IDS.length === 0) return;
  const report = await buildDirectReport(session);
  const parts  = splitForTelegram(report);
  for (const chatId of AUTH_CHAT_IDS) {
    for (let p = 0; p < parts.length; p++) {
      const payload: Record<string, unknown> = {
        chat_id:    chatId,
        text:       parts[p],
        parse_mode: 'Markdown',
      };
      if (p === parts.length - 1) payload.reply_markup = REPORT_KEYBOARD; // nút gắn ở tin cuối
      await axios.post(`${TELEGRAM_API}/sendMessage`, payload, { timeout: 10_000 })
        .catch(() => axios.post(`${TELEGRAM_API}/sendMessage`, { ...payload, parse_mode: undefined }, { timeout: 10_000 })
          .catch((e) => logger.warn(`[Telegram] Gửi báo cáo tới ${chatId} lỗi: ${(e as Error).message}`)));
    }
  }
}
