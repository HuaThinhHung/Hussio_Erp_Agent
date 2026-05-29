/**
 * ============================================================
 * Q-ERP Login Service — đăng nhập KHÔNG cần terminal
 * ============================================================
 * Nút "Đăng nhập Q-ERP" trên web gọi startQerpLogin():
 *   → mở Chrome thật (trên MÁY CHỦ) tới portal QianYi,
 *   → chạy nền chờ tới khi vào được trang chính (đăng nhập xong),
 *   → tự lưu phiên (persistent profile) rồi đóng cửa sổ.
 * Frontend hỏi getLoginState() mỗi vài giây để biết đã xong chưa.
 *
 * Lưu ý: cửa sổ Chrome hiện ra trên máy chủ (máy chạy app), không phải
 * trên máy người bấm từ xa — vì phiên gắn với máy chủ.
 * ============================================================
 */
import { launchQerpContext } from '../lib/qerpScraper';
import { logger } from '../lib/logger';

const PORTAL_URL = process.env.QERP_PORTAL_URL || 'https://asia.qianyierp.com';

export type LoginState = 'idle' | 'waiting' | 'success' | 'error';

let state: LoginState = 'idle';
let message = '';
let startedAt = 0;

export function getLoginState(): { state: LoginState; message: string } {
  return { state, message };
}

/** Mở cửa sổ đăng nhập (chạy nền, trả về ngay). */
export function startQerpLogin(): { state: LoginState; message: string } {
  // Đang chờ rồi thì không mở thêm cửa sổ
  if (state === 'waiting' && Date.now() - startedAt < 11 * 60 * 1000) {
    return { state, message: message || 'Đang chờ đăng nhập trong cửa sổ Chrome đã mở trên máy chủ.' };
  }

  state = 'waiting';
  startedAt = Date.now();
  message = 'Đã mở cửa sổ Chrome trên máy chủ — vui lòng đăng nhập Q-ERP rồi để yên (hệ thống tự nhận).';

  // Chạy nền, không chặn HTTP response
  (async () => {
    try {
      const ctx  = await launchQerpContext(false); // headed — phải hiện cửa sổ
      const page = ctx.pages()[0] ?? await ctx.newPage();
      await page.goto(PORTAL_URL).catch(() => {});

      let ok = false;
      for (let i = 0; i < 300; i++) {            // tối đa ~10 phút
        await page.waitForTimeout(2000);
        let url = '';
        try { url = page.url(); } catch { break; }                       // tab đã đóng
        if (/\/views\//.test(url) && !/\/views\/(login|register)/.test(url)) { ok = true; break; }
        if (ctx.pages().length === 0) break;
      }

      if (ok) {
        await page.waitForTimeout(3000);          // để profile ghi phiên
        state = 'success';
        message = 'Đã kết nối Q-ERP thành công.';
        logger.info('[QerpLogin] Đăng nhập thành công, đã lưu phiên.');
      } else {
        state = 'error';
        message = 'Chưa đăng nhập xong (hết thời gian chờ). Bấm "Đăng nhập Q-ERP" để thử lại.';
        logger.warn('[QerpLogin] Hết thời gian chờ đăng nhập.');
      }
      await ctx.close();                          // persistent context lưu profile khi đóng
    } catch (e) {
      state = 'error';
      message = `Lỗi mở trình duyệt: ${(e as Error).message}`;
      logger.error('[QerpLogin] Lỗi:', e);
    }
  })();

  return { state, message };
}
