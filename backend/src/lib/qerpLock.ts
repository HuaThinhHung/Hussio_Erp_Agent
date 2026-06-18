/**
 * ============================================================
 * qerpLock.ts — Khoá DÙNG CHUNG cho mọi thao tác mở Chrome profile Q-ERP
 * ============================================================
 * Chromium khoá user-data-dir (SingletonLock) → KHÔNG được mở 2 persistent
 * context đồng thời trên cùng profile (data/qerp-profile). Backend chạy CHUNG
 * 1 process: HTTP server + cron scheduler + Telegram bot. Nếu cron đang quét mà
 * sếp bấm nút "Quét"/"Đăng nhập" trên web → 2 context cùng mở → crash.
 *
 * MỌI điểm mở context phải đi qua withQerpLock() để nối đuôi TUẦN TỰ.
 * Route HTTP có thể hỏi isQerpBusy() để trả 409 thay vì mở context thứ hai.
 *
 * LƯU Ý: chỉ bọc ở TẦNG VÀO (scrapeInventory, interceptEndpoints,
 * scrapePaginated, validateCookieHealth, startQerpLogin). KHÔNG bọc lồng nhau
 * (hàm đã bọc không gọi hàm đã bọc khác trong khi đang giữ khoá) → tránh deadlock.
 * ============================================================
 */
import { logger } from './logger';

let chain: Promise<unknown> = Promise.resolve();
let busy = false;
let currentLabel = '';

/** Có thao tác Q-ERP nào đang mở/giữ Chrome không (để route trả 409). */
export function isQerpBusy(): boolean {
  return busy;
}

/** Nhãn của thao tác đang chạy (để thông báo cho người dùng). */
export function qerpBusyLabel(): string {
  return currentLabel;
}

/**
 * Nối tiếp fn vào hàng đợi — đảm bảo không có 2 fn mở Chrome chạy đồng thời.
 * fn nào throw cũng không làm vỡ hàng đợi cho fn sau.
 */
export function withQerpLock<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const run = chain.then(async () => {
    busy = true;
    currentLabel = label;
    logger.info(`[QerpLock] ▶ ${label}`);
    try {
      return await fn();
    } finally {
      busy = false;
      currentLabel = '';
      logger.info(`[QerpLock] ✔ ${label}`);
    }
  });
  chain = run.then(() => undefined, () => undefined);
  return run as Promise<T>;
}
