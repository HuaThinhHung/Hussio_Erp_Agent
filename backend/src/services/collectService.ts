/**
 * ============================================================
 * Collect Service — Thu thập dữ liệu hằng ngày → snapshot
 * ============================================================
 *  - Doanh thu: đọc Google Sheet (read-only)
 *  - Tồn kho:   scraper Q-ERP (Playwright) — gắn ở bước sau
 * Gộp & lưu snapshot theo ngày. Dùng cho cron + nút "Quét ngay".
 * ============================================================
 */
import { fetchRevenue } from '../lib/sheetClient';
import { scrapeInventory, hasQerpAuth } from '../lib/qerpScraper';
import {
  patchTodaySnapshot,
  getLatestSnapshot,
  appendScrapeLog,
  todayVN,
  DaySnapshot,
  InventoryData,
} from './storageService';
import { logger } from '../lib/logger';

// gid của tab doanh thu tháng hiện tại (mỗi tháng đổi 1 lần qua .env)
const REVENUE_GID   = process.env.GOOGLE_SHEET_REVENUE_GID || '422540415';
const REVENUE_MONTH = process.env.GOOGLE_SHEET_REVENUE_MONTH || ''; // nhãn hiển thị, vd "2026-05"

/** Thu thập doanh thu từ Google Sheet → patch snapshot hôm nay */
export async function collectRevenue(): Promise<DaySnapshot> {
  const revenue = await fetchRevenue({ gid: REVENUE_GID, month: REVENUE_MONTH });
  logger.info(`[Collect] Doanh thu: target=${revenue.targetGMV} actual=${revenue.actualGMV} (${revenue.pctTarget}%)`);
  return patchTodaySnapshot({ revenue, collected: { revenue: true } as DaySnapshot['collected'] });
}

/** Gắn dữ liệu tồn kho (từ scraper) vào snapshot hôm nay */
export async function collectInventory(inventory: InventoryData): Promise<DaySnapshot> {
  logger.info(`[Collect] Tồn kho: ${inventory.totalSkus} SKU, ${inventory.lowStockCount} cảnh báo`);
  return patchTodaySnapshot({ inventory, collected: { inventory: true } as DaySnapshot['collected'] });
}

/** Thu thập tất cả nguồn hiện có (doanh thu chắc chắn; tồn kho nếu scraper sẵn sàng) */
export async function collectAll(): Promise<{ snapshot: DaySnapshot; errors: string[] }> {
  const errors: string[] = [];

  try {
    await collectRevenue();
  } catch (e) {
    const msg = `Doanh thu (Sheet): ${(e as Error).message}`;
    errors.push(msg);
    logger.error(`[Collect] ${msg}`);
  }

  // Tồn kho — scrape Q-ERP nếu đã đăng nhập (npm run qerp:login)
  const scrapeStart = Date.now();
  let scrapeSuccess = false;
  let skuCount = 0;
  const scrapeErrors: string[] = [];

  try {
    if (await hasQerpAuth()) {
      const inv = await scrapeInventory();
      await collectInventory(inv);
      scrapeSuccess = true;
      skuCount = inv.totalSkus;
    } else {
      const msg = 'Tồn kho: chưa đăng nhập Q-ERP (chạy: npm run qerp:login)';
      errors.push(msg);
      scrapeErrors.push(msg);
    }
  } catch (e) {
    const msg = `Tồn kho (scrape): ${(e as Error).message}`;
    errors.push(msg);
    scrapeErrors.push(msg);
    logger.error(`[Collect] ${msg}`);
  }

  // Ghi lịch sử scrape
  await appendScrapeLog({
    ts:         new Date().toISOString(),
    date:       todayVN(),
    success:    scrapeSuccess,
    skuCount,
    errors:     scrapeErrors,
    durationMs: Date.now() - scrapeStart,
  }).catch(() => {});

  const snapshot = (await getLatestSnapshot())!;
  return { snapshot, errors };
}
