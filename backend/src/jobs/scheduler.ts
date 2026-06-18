/**
 * ============================================================
 * Scheduler — Cập nhật dữ liệu giờ hành chính + báo cáo Telegram
 * ============================================================
 * Khung giờ hành chính: CẢ TUẦN (T2 → CN), 08:00 → 20:00 (giờ VN).
 *
 *  🔄 CẬP NHẬT DỮ LIỆU (ngầm — KHÔNG gửi Telegram):
 *      • Tồn kho Q-ERP : quét lại mỗi 2 giờ  → 8·10·12·14·16·18·20h
 *      • Doanh thu Sheet: đọc lại mỗi 30 phút → :15 và :45 mỗi giờ
 *      → Dashboard luôn "tươi", không cần bấm "Quét ngay".
 *
 *  📣 BÁO CÁO TELEGRAM (4 mốc/ngày — gọn, không spam):
 *      ☀️  08:00 — Báo cáo đầu ngày
 *      🌤️  12:00 — Cập nhật giữa ngày
 *      🌇  16:00 — Cập nhật buổi chiều
 *      🌙  20:00 — Tổng kết cuối ngày (liệt kê đầy đủ hàng sắp hết)
 *
 *  🚨 CẢNH BÁO SKU sắp hết: bắn ngay khi phát hiện mã MỚI nguy cấp
 *      (gạn trùng trong ngày — mỗi mã chỉ báo 1 lần/ngày, không lặp).
 *
 *  🗑️  02:00 Chủ Nhật — dọn snapshot cũ > 90 ngày.
 *
 * Cảnh báo phiên Q-ERP hết hạn / quét lỗi đều ĐƯỢC GẠN TRÙNG:
 * chỉ báo 1 lần cho tới khi tình trạng hồi phục → tránh dội tin.
 * ============================================================
 */
import cron from 'node-cron';
import axios from 'axios';
import { sendDirectReport, ReportSession } from '../lib/telegramBot';
import { collectAll, collectRevenue } from '../services/collectService';
import { validateCookieHealth } from '../lib/qerpScraper';
import { detectAnomalies } from '../services/anomalyService';
import { buildBrainReport } from '../services/brainService';
import { dataHealthAlertText } from '../services/dataHealthService';
import {
  cleanOldSnapshots,
  getLatestInventorySnapshot,
  InventoryItem,
} from '../services/storageService';
import { logger } from '../lib/logger';

const TZ = 'Asia/Ho_Chi_Minh';

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_IDS  = (process.env.TELEGRAM_CHAT_ID || '')
  .split(',').map((s) => s.trim()).filter(Boolean);

// ─── Trạng thái runtime (chống chồng nhịp + gạn trùng cảnh báo) ──
let collecting       = false;   // khoá: đang thu thập → bỏ qua nhịp mới
let sessionAlerted   = false;   // đã báo "phiên Q-ERP hết hạn" → chờ hồi phục mới báo lại
let scrapeErrAlerted = false;   // đã báo "quét lỗi" → chờ quét lại OK mới báo lại
const alertedSkus      = new Set<string>(); // SKU đã cảnh báo trong ngày (gạn trùng)
const alertedAnomalies = new Set<string>(); // bất thường đã cảnh báo trong ngày (gạn trùng theo id)
let alertDate          = '';      // ngày của các Set cảnh báo (đổi ngày → reset)

function vnDate(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ });
}

async function sendAlert(message: string): Promise<void> {
  if (!TELEGRAM_BOT_TOKEN || TELEGRAM_CHAT_IDS.length === 0) return;
  for (const chatId of TELEGRAM_CHAT_IDS) {
    try {
      await axios.post(
        `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
        { chat_id: chatId, text: message, parse_mode: 'Markdown' },
        { timeout: 10_000 }
      );
    } catch (err) {
      logger.error(`[Telegram] Gửi cảnh báo tới ${chatId} thất bại:`, err);
    }
  }
}

/**
 * Cảnh báo SKU nguy cấp (hết hàng / còn ≤ 3 ngày bán) — chỉ bắn cho mã
 * MỚI rơi vào nguy cấp trong ngày, gạn trùng để không dội tin mỗi 2h.
 */
async function checkAndAlertLowStock(): Promise<void> {
  const snap  = await getLatestInventorySnapshot();
  const items = snap?.inventory?.items ?? [];
  if (!items.length) return;

  // Sang ngày mới → reset danh sách đã cảnh báo
  const today = vnDate();
  if (today !== alertDate) { alertedSkus.clear(); alertedAnomalies.clear(); alertDate = today; }

  const critical = items.filter(
    (i: InventoryItem) => i.tag === 'low' && (i.availableQty <= 0 || (i.daysLeft ?? 999) <= 3)
  );
  const fresh = critical.filter((i) => !alertedSkus.has(i.productCode));
  if (!fresh.length) return;

  fresh.forEach((i) => alertedSkus.add(i.productCode));
  fresh.sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));

  const lines: string[] = [`🚨 *SKU SẮP HẾT — CẦN NHẬP GẤP* (${fresh.length} mã mới)`, ``];
  fresh.slice(0, 12).forEach((i) => {
    const urgency = i.availableQty <= 0 ? '🔴 HẾT' : (i.daysLeft ?? 0) <= 3 ? '🟠' : '🟡';
    const days    = i.daysLeft && i.daysLeft < 999 ? ` · còn ~${Math.round(i.daysLeft)}N` : '';
    lines.push(`${urgency} \`${i.productCode}\` — còn *${i.availableQty}* cái${days}`);
  });
  if (fresh.length > 12) lines.push(`_...và ${fresh.length - 12} mã khác_`);
  await sendAlert(lines.join('\n'));
  logger.info(`[Sync] 🚨 Đã cảnh báo ${fresh.length} SKU nguy cấp mới.`);
}

/**
 * Cảnh báo BẤT THƯỜNG (Bộ não AI — z-score) cho các tín hiệu high/medium MỚI
 * trong ngày, gạn trùng theo id để không dội tin mỗi nhịp quét.
 */
async function checkAndAlertAnomalies(): Promise<void> {
  let anomalies: Awaited<ReturnType<typeof detectAnomalies>> = [];
  try { anomalies = await detectAnomalies(); } catch { return; }

  const today = vnDate();
  if (today !== alertDate) { alertedSkus.clear(); alertedAnomalies.clear(); alertDate = today; }

  const fresh = anomalies.filter(
    (a) => (a.severity === 'high' || a.severity === 'medium') && !alertedAnomalies.has(a.id)
  );
  if (!fresh.length) return;
  fresh.forEach((a) => alertedAnomalies.add(a.id));

  const lines: string[] = [`🧠 *BẤT THƯỜNG CẦN CHÚ Ý* (${fresh.length} tín hiệu mới)`, ``];
  fresh.slice(0, 8).forEach((a) => {
    const icon = a.severity === 'high' ? '🔴' : '🟠';
    lines.push(`${icon} ${a.title}\n   _${a.detail}_`);
  });
  await sendAlert(lines.join('\n'));
  logger.info(`[Sync] 🧠 Đã cảnh báo ${fresh.length} bất thường mới.`);
}

/** Sinh báo cáo Bộ não AI (LLM) + đẩy "việc nên làm hôm nay" qua Telegram (1 lần/sáng). */
async function generateAndPushBrain(): Promise<void> {
  try {
    const brain = await buildBrainReport();
    if (!brain.actionsToday.length) return;
    const lines: string[] = [`🧠 *VIỆC NÊN LÀM HÔM NAY* — Bộ não AI`, ``];
    brain.actionsToday.slice(0, 5).forEach((a) => {
      lines.push(`*${a.priority}. ${a.action}*`);
      lines.push(`   _${a.why}_${a.impact ? `\n   → ${a.impact}` : ''}`);
    });
    await sendAlert(lines.join('\n'));
    logger.info(`[Sync] 🧠 Đã gửi ${brain.actionsToday.length} hành động hôm nay (health=${brain.health}).`);
  } catch (e) {
    logger.warn(`[Sync] Brain lỗi: ${(e as Error).message}`);
  }

  // Cảnh báo sức khỏe dữ liệu (số liệu cũ/đứng/đứt) — chỉ gửi nếu CÓ vấn đề
  try {
    const txt = await dataHealthAlertText();
    if (txt) { await sendAlert(txt); logger.info('[Sync] 🩺 Đã gửi cảnh báo sức khỏe dữ liệu.'); }
  } catch { /* bỏ qua */ }
}

/**
 * Một nhịp cập nhật: kiểm tra phiên → quét Q-ERP + đọc Sheet → cảnh báo SKU.
 * Nếu là mốc báo cáo (report=true) thì gửi luôn báo cáo Telegram tương ứng.
 */
async function runSync(report: boolean, session?: ReportSession): Promise<void> {
  if (collecting) {
    logger.warn('[Sync] Bỏ qua nhịp này — lần thu thập trước chưa xong.');
    return;
  }
  collecting = true;
  const label = session ?? 'refresh';
  try {
    // 1) Phiên Q-ERP còn hạn?
    const health = await validateCookieHealth();
    if (!health.valid) {
      if (!sessionAlerted) {
        await sendAlert(
          `🔔 *[PHIÊN Q-ERP HẾT HẠN]*\n\nKhông quét được tồn kho.\nChi tiết: _${health.error}_\n\n` +
          `👉 Bấm *"Đăng nhập Q-ERP"* trên web hoặc chạy \`npm run qerp:login\`.\n` +
          `_(Sẽ không lặp lại cảnh báo này cho tới khi phiên hoạt động lại.)_`
        );
        sessionAlerted = true;
      }
      logger.error(`[Sync ${label}] Phiên Q-ERP hết hạn: ${health.error}`);
      // Vẫn gửi báo cáo từ snapshot cũ nếu đây là mốc báo cáo
      if (report && session) await sendDirectReport(session).catch(() => {});
      return;
    }
    if (sessionAlerted) {            // vừa hồi phục → báo 1 lần rồi tắt cờ
      sessionAlerted = false;
      await sendAlert('✅ *Phiên Q-ERP đã hoạt động trở lại* — tiếp tục quét bình thường.').catch(() => {});
    }

    // 2) Quét tồn kho + đọc doanh thu → lưu snapshot
    const { errors } = await collectAll();
    // Chỉ cảnh báo khi LỖI TỒN KHO thật (các lỗi này đều mở đầu bằng "Tồn kho").
    // Lỗi "Tổng quan KD (console)" là best-effort — không kích hoạt cảnh báo này.
    const scraperFailed = errors.some((e) => /^tồn kho/i.test(e));
    if (scraperFailed && !scrapeErrAlerted) {
      await sendAlert(
        `⚠️ *[QUÉT TỒN KHO LỖI]*\n${errors.map((e) => `- ${e}`).join('\n')}\n\n` +
        `_Web tạm dùng snapshot gần nhất._`
      );
      scrapeErrAlerted = true;
    } else if (!scraperFailed) {
      scrapeErrAlerted = false;
    }

    // 3) Cảnh báo SKU nguy cấp mới (gạn trùng) + bất thường (Bộ não AI)
    await checkAndAlertLowStock();
    await checkAndAlertAnomalies();
    // (Báo cáo Bộ não AI buổi sáng chạy NGOÀI khoá `collecting` — xem cron 08:00 —
    //  vì gọi LLM tới ~90s, không được giữ khoá chặn nhịp quét/poll.)

    // 4) Gửi báo cáo nếu là mốc báo cáo
    if (report && session) {
      await sendDirectReport(session);
      logger.info(`[Sync] ✅ Đã gửi báo cáo "${session}".`);
    } else {
      logger.info('[Sync] ✅ Cập nhật dữ liệu ngầm xong (không gửi Telegram).');
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Lỗi không xác định';
    logger.error(`[Sync ${label}] Lỗi:`, error);
    await sendAlert(`❌ *[LỖI HỆ THỐNG khi cập nhật]*\n\`${msg}\``).catch(() => {});
  } finally {
    collecting = false;
  }
}

/** Đọc doanh thu Sheet ngầm (nhẹ) — bỏ qua nếu đang có nhịp quét để khỏi ghi đè snapshot. */
async function runRevenuePoll(): Promise<void> {
  if (collecting) return;
  collecting = true;
  try {
    await collectRevenue();
    logger.info('[Sync] 💰 Cập nhật doanh thu (Sheet) ngầm xong.');
  } catch (e) {
    logger.warn(`[Sync] Đọc Sheet (poll) lỗi: ${(e as Error).message}`);
  } finally {
    collecting = false;
  }
}

// ════════════════════════════════════════════════════════════
// Đăng ký cron — cả tuần (T2 → CN), giờ VN
// ════════════════════════════════════════════════════════════

// 📣 Quét + BÁO CÁO tại 4 mốc 8 / 12 / 16 / 20h
cron.schedule('0 8 * * *',  async () => { await runSync(true, 'morning'); await generateAndPushBrain(); }, { timezone: TZ });
cron.schedule('0 12 * * *', () => runSync(true, 'midday'),    { timezone: TZ });
cron.schedule('0 16 * * *', () => runSync(true, 'afternoon'), { timezone: TZ });
cron.schedule('0 20 * * *', () => runSync(true, 'evening'),   { timezone: TZ });

// 🔄 Quét NGẦM xen giữa (10 / 14 / 18h) — chỉ cập nhật web, không gửi Telegram
cron.schedule('0 10,14,18 * * *', () => runSync(false), { timezone: TZ });

// 💰 Doanh thu Sheet ngầm mỗi 30 phút (:15 & :45) trong 08–20h — lệch nhịp quét để không đụng
cron.schedule('15,45 8-20 * * *', () => runRevenuePoll(), { timezone: TZ });

// 🗑️ Dọn snapshot cũ > 90 ngày — 02:00 Chủ Nhật
cron.schedule('0 2 * * 0', async () => {
  logger.info('[Cron Cleanup] 🗑️ Dọn snapshot cũ hơn 90 ngày...');
  try {
    const count = await cleanOldSnapshots(90);
    logger.info(`[Cron Cleanup] ✅ Đã xoá ${count} snapshot.`);
  } catch (error) {
    logger.error('[Cron Cleanup] Lỗi:', error);
  }
}, { timezone: TZ });

// ─── Export ──────────────────────────────────────────────────
export function startScheduler(): void {
  logger.info('✅ Scheduler khởi động — giờ hành chính CẢ TUẦN 08:00–20:00 (giờ VN):');
  logger.info('   🔄 Quét tồn kho mỗi 2h (8·10·12·14·16·18·20h) — cập nhật web ngầm');
  logger.info('   💰 Đọc doanh thu Sheet mỗi 30 phút (:15 & :45) — cập nhật web ngầm');
  logger.info('   📣 Báo cáo Telegram: ☀️08:00 · 🌤️12:00 · 🌇16:00 · 🌙20:00');
  logger.info('   🚨 Cảnh báo SKU sắp hết: bắn ngay khi có mã mới nguy cấp (gạn trùng/ngày)');
  logger.info('   🗑️ 02:00 Chủ Nhật — dọn snapshot cũ > 90 ngày');
}
