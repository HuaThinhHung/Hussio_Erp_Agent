import axios from 'axios';
import { runAgent } from '../services/agentService';
import { fetchRevenue, computeProfitLoss } from './sheetClient';
import { getLatestInventorySnapshot } from '../services/storageService';
import { buildPurchaseAdvisory } from '../services/advisorService';
import { ChatMessage, MessageRole } from '../types';
import { logger } from './logger';

const REVENUE_GID = process.env.GOOGLE_SHEET_REVENUE_GID || '422540415';

/** 3.87 tỷ · 469 tr · 21.051.300đ */
function fmtShort(n: number): string {
  if (!n) return '0đ';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return n.toLocaleString('vi-VN') + 'đ';
}

// ─── Config ──────────────────────────────────────────────────
const TOKEN        = process.env.TELEGRAM_BOT_TOKEN;
const AUTH_CHAT_ID = Number(process.env.TELEGRAM_CHAT_ID);
const TELEGRAM_API = `https://api.telegram.org/bot${TOKEN}`;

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

async function buildDirectReport(): Promise<string> {
  const today    = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const time     = new Date().toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
  const monthNum = parseInt(today.split('-')[1], 10);

  const lines: string[] = [
    `📊 *BÁO CÁO HUSSIO — ${today}* (${time})`,
    ``,
  ];

  // ── Doanh thu đa kênh (Google Sheet realtime) ──
  try {
    const rev  = await fetchRevenue({ gid: REVENUE_GID });
    const icon = rev.pctTarget >= 90 ? '🟢' : rev.pctTarget >= 70 ? '🟠' : '🔴';
    lines.push(`💰 *Doanh thu tháng:* ${fmtShort(rev.actualGMV)} / ${fmtShort(rev.targetGMV)}`);
    lines.push(`${icon} Đạt *${rev.pctTarget}%* mục tiêu`);
    lines.push(`   • Facebook: ${fmtShort(rev.byChannel.facebook)}`);
    lines.push(`   • Shopee: ${fmtShort(rev.byChannel.shopee)}`);
    lines.push(`   • TikTok: ${fmtShort(rev.byChannel.tiktok)}`);
    lines.push(`   • Website: ${fmtShort(rev.byChannel.web)}`);
  } catch {
    lines.push(`💰 *Doanh thu:* _Lỗi đọc Google Sheet_`);
  }

  lines.push(``);

  // ── Lời/Lỗ theo kênh (tạm tính từ % chi phí) ──
  try {
    const pl   = await computeProfitLoss({ revenueGid: REVENUE_GID, monthNum });
    const icon = pl.totals.profit >= 0 ? '🟢' : '🔴';
    lines.push(`${icon} *Lợi nhuận tạm tính:* ${fmtShort(pl.totals.profit)} (biên *${pl.totals.marginPct}%*)`);
    pl.channels.forEach((c) => lines.push(`   • ${c.channel}: ${fmtShort(c.profit)} (${c.marginPct}%)`));
  } catch { /* bỏ qua nếu chưa có dữ liệu chi phí */ }

  lines.push(``);

  // ── Tồn kho (từ snapshot scraper Q-ERP, nếu có) ──
  try {
    const snap = await getLatestInventorySnapshot();
    if (snap?.inventory) {
      const inv  = snap.inventory;
      const icon = inv.lowStockCount > 0 ? '⚠️' : '✅';
      const deadPct = inv.totalStockValue > 0 ? Math.round((inv.deadStockValue / inv.totalStockValue) * 100) : 0;
      lines.push(`📦 *Tồn kho:* ${inv.totalSkus} SKU · giá trị ${fmtShort(inv.totalStockValue)}`);
      lines.push(`   • 🔥 Bán chạy ${inv.hotCount} · 🆕 Mới ${inv.newCount} · 🧊 Chậm ${inv.slowCount}`);
      lines.push(`   • 💸 Vốn đọng: ${fmtShort(inv.deadStockValue)} (${deadPct}% giá trị tồn)`);
      lines.push(`   • ${icon} Sắp hết: ${inv.lowStockCount} SKU`);
      const low = (inv.items ?? [])
        .filter((i) => i.tag === 'low')
        .sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0))
        .slice(0, 3);
      if (low.length) {
        lines.push(`   *Cần nhập gấp:* ${low.map((i) => `${i.productCode} (còn ${i.availableQty})`).join(', ')}`);
      }
    } else {
      lines.push(`📦 *Tồn kho:* _Chưa kết nối scraper Q-ERP_`);
    }
  } catch { /* ignore */ }

  lines.push(``);
  lines.push(`_HUSSIO ERP Agent · Sheet (doanh thu) + Q-ERP (tồn kho)_`);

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
    const rev   = await fetchRevenue({ gid: REVENUE_GID });
    const total = rev.byChannel.facebook + rev.byChannel.shopee + rev.byChannel.tiktok + rev.byChannel.web;
    const val   = rev.byChannel[channel] ?? 0;
    const share = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
    lines.push(`💰 *Doanh thu:* ${fmtShort(val)}`);
    lines.push(`📊 Chiếm *${share}%* tổng doanh thu tháng`);

    // Lời/lỗ (chỉ FB/Shopee/TikTok có tỷ lệ chi phí trong sheet)
    const pl = await computeProfitLoss({ revenueGid: REVENUE_GID, monthNum });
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
  message?: { chat: { id: number }; text?: string };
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
          if (AUTH_CHAT_ID && cbChatId !== AUTH_CHAT_ID) continue;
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

        // ── Built-in commands ────────────────────────────────
        if (text === '/start') {
          await sendReply(chatId,
            '👋 *HUSSIO ERP Agent đã sẵn sàng!*\n\n' +
            'Tôi có thể giúp anh:\n' +
            '📦 Kiểm tra tồn kho sản phẩm\n' +
            '🚚 Xem đơn hàng chờ xuất kho\n' +
            '📋 Tạo phiếu nhập hàng ASN\n\n' +
            '*Lệnh có sẵn:*\n' +
            '• /report — Báo cáo + nút xem từng kênh bán hàng\n' +
            '• /clear — Xoá lịch sử trò chuyện\n' +
            '• /start — Xem hướng dẫn\n\n' +
            '💡 Trong báo cáo có nút *Facebook · Shopee · TikTok · Website* — bấm để xem riêng từng kênh.\n\n' +
            '_Hoặc gõ câu hỏi bất kỳ bằng tiếng Việt_ 🇻🇳'
          );
          continue;
        }

        if (text === '/clear') {
          histories.delete(chatId);
          await sendReply(chatId, '✅ Đã xoá lịch sử cuộc trò chuyện.');
          continue;
        }

        // /report — gửi báo cáo trực tiếp KHÔNG cần Claude API
        if (text === '/report') {
          await sendTyping(chatId);
          try {
            await sendWithKeyboard(chatId, await buildDirectReport());
          } catch (err) {
            await sendReply(chatId, '❌ Không thể tạo báo cáo. Kiểm tra lại credentials trong .env');
          }
          continue;
        }

        // Auth check — only respond to authorised chat
        if (AUTH_CHAT_ID && chatId !== AUTH_CHAT_ID) {
          logger.warn(`[Telegram] Ignoring message from unauthorised chat ${chatId}`);
          continue;
        }

        // Fire-and-forget (non-blocking)
        handleMessage(chatId, text).catch(err =>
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
  if (!TOKEN || !AUTH_CHAT_ID) {
    logger.info('[Telegram] TOKEN hoặc CHAT_ID chưa cấu hình, bỏ qua polling.');
    return;
  }
  running = true;
  logger.info('[Telegram] 🤖 Bot polling bắt đầu — chờ tin nhắn...');
  pollLoop().catch(err => logger.error('[Telegram] Fatal polling error:', err));
}

export function stopTelegramBot(): void {
  running = false;
  logger.info('[Telegram] Bot polling dừng.');
}

/** Gửi báo cáo trực tiếp từ bên ngoài (dùng cho scheduler hoặc frontend trigger) */
export async function sendDirectReport(): Promise<void> {
  if (!TOKEN || !AUTH_CHAT_ID) return;
  const report = await buildDirectReport();
  await axios.post(`${TELEGRAM_API}/sendMessage`, {
    chat_id:     AUTH_CHAT_ID,
    text:        report,
    parse_mode:  'Markdown',
    reply_markup: REPORT_KEYBOARD,
  }, { timeout: 10_000 });
}
