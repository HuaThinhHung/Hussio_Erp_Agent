/**
 * ============================================================
 * Q-ERP Login Service
 * ============================================================
 * Hai chế độ:
 *   1) AUTO (ưu tiên): nếu có QERP_USERNAME + QERP_PASSWORD trong .env
 *      → tự điền form, đăng nhập, lưu phiên — không cần người.
 *   2) THỦ CÔNG (fallback): mở cửa sổ Chrome trên máy chủ, chờ người đăng nhập tay.
 *
 * Cả hai đều lưu phiên vào persistent profile (data/qerp-profile).
 * ============================================================
 */
import { launchQerpContext, autoLoginWithCredentials } from '../lib/qerpScraper';
import { withQerpLock } from '../lib/qerpLock';
import { logger } from '../lib/logger';

const PORTAL_URL = process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com';

export type LoginState = 'idle' | 'waiting' | 'success' | 'error';

let state: LoginState = 'idle';
let message = '';
let startedAt = 0;

export function getLoginState(): { state: LoginState; message: string } {
  return { state, message };
}

/**
 * Bắt đầu đăng nhập Q-ERP.
 * - Nếu có credentials trong .env → auto-login ngầm (không cần mở cửa sổ).
 * - Nếu không có → mở cửa sổ Chrome thủ công như cũ.
 */
export function startQerpLogin(): { state: LoginState; message: string } {
  if (state === 'waiting' && Date.now() - startedAt < 11 * 60 * 1000) {
    return { state, message: message || 'Đang xử lý đăng nhập...' };
  }

  state    = 'waiting';
  startedAt = Date.now();

  const hasCredentials = !!(process.env.QERP_USERNAME && process.env.QERP_PASSWORD);
  message = hasCredentials
    ? '🤖 Đang tự động đăng nhập Q-ERP bằng tài khoản đã cấu hình...'
    : '🖥️ Đã mở cửa sổ Chrome trên máy chủ — vui lòng đăng nhập Q-ERP rồi để yên.';

  if (hasCredentials) {
    // ── Chế độ AUTO ──────────────────────────────────────────
    (async () => {
      try {
        await withQerpLock('login:auto', async () => {
          const ctx = await launchQerpContext(false);
          try { await autoLoginWithCredentials(ctx); } finally { await ctx.close(); }
        });
        state   = 'success';
        message = '✅ Đăng nhập Q-ERP tự động thành công! Hệ thống sẵn sàng quét kho.';
        logger.info('[QerpLogin] Auto-login thành công.');
      } catch (e) {
        state   = 'error';
        message = `❌ Auto-login thất bại: ${(e as Error).message}`;
        logger.error('[QerpLogin] Auto-login lỗi:', e);
      }
    })();
  } else {
    // ── Chế độ THỦ CÔNG ──────────────────────────────────────
    (async () => {
      try {
        await withQerpLock('login:manual', async () => {
          const ctx  = await launchQerpContext(false);
          const page = ctx.pages()[0] ?? await ctx.newPage();
          await page.goto(PORTAL_URL).catch(() => {});

          let ok = false;
          for (let i = 0; i < 300; i++) {
            await page.waitForTimeout(2000);
            let url = '';
            try { url = page.url(); } catch { break; }
            if (/\/views\//.test(url) && !/\/views\/(login|register)/.test(url)) { ok = true; break; }
            if (ctx.pages().length === 0) break;
          }

          if (ok) {
            await page.waitForTimeout(3000);
            state   = 'success';
            message = '✅ Đã kết nối Q-ERP thành công.';
            logger.info('[QerpLogin] Đăng nhập thủ công thành công.');
          } else {
            state   = 'error';
            message = '⏰ Hết thời gian chờ. Bấm "Đăng nhập Q-ERP" để thử lại.';
            logger.warn('[QerpLogin] Hết thời gian chờ đăng nhập thủ công.');
          }
          await ctx.close();
        });
      } catch (e) {
        state   = 'error';
        message = `❌ Lỗi mở trình duyệt: ${(e as Error).message}`;
        logger.error('[QerpLogin] Lỗi:', e);
      }
    })();
  }

  return { state, message };
}
