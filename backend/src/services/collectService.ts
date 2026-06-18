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
import { scrapeBusinessOverview } from '../lib/qerpConsoleScraper';
import {
  patchTodaySnapshot,
  getLatestSnapshot,
  appendScrapeLog,
  todayVN,
  DaySnapshot,
  InventoryData,
  BusinessOverview,
} from './storageService';
import { logger } from '../lib/logger';

const REVENUE_MONTH = process.env.GOOGLE_SHEET_REVENUE_MONTH || ''; // nhãn hiển thị (tuỳ chọn)

/**
 * Thu thập doanh thu từ Google Sheet → patch snapshot hôm nay.
 * QUAN TRỌNG: KHÔNG ép gid tháng cũ. Để gid = env (nếu sếp set) HOẶC undefined
 * → fetchRevenue tự chọn tab THÁNG HIỆN TẠI (currentRevenueGid). Trước đây mặc
 * định '422540415' (tab T5) khiến snapshot đọc nhầm tháng → doanh thu "đứng số".
 */
export async function collectRevenue(): Promise<DaySnapshot> {
  const revenue = await fetchRevenue({
    gid:   process.env.GOOGLE_SHEET_REVENUE_GID || undefined,
    month: REVENUE_MONTH || undefined,
  });
  logger.info(`[Collect] Doanh thu (${revenue.month}): target=${revenue.targetGMV} actual=${revenue.actualGMV} (${revenue.pctTarget}%)`);
  return patchTodaySnapshot({ revenue, collected: { revenue: true } as DaySnapshot['collected'] });
}

/** Gắn dữ liệu tồn kho (từ scraper) vào snapshot hôm nay */
export async function collectInventory(inventory: InventoryData): Promise<DaySnapshot> {
  logger.info(`[Collect] Tồn kho: ${inventory.totalSkus} SKU, ${inventory.lowStockCount} cảnh báo`);
  return patchTodaySnapshot({ inventory, collected: { inventory: true } as DaySnapshot['collected'] });
}

/** Gắn dữ liệu tổng quan kinh doanh (console/*) vào snapshot hôm nay */
export async function collectBusinessOverview(business: BusinessOverview): Promise<DaySnapshot> {
  logger.info(`[Collect] Tổng quan KD: ${business.capturedEndpoints.length} endpoint`);
  // Bỏ 'raw' trước khi PERSIST vào snapshot ngày: raw đã được lưu riêng ở
  // data/qerp-console-raw.json (saveModuleRaw). Lưu lại trong snapshot vừa
  // trùng lặp vừa làm phình file + chậm các endpoint trend (đọc tới 60 snapshot).
  const slim: BusinessOverview = { ...business };
  delete slim.raw;
  return patchTodaySnapshot({ business: slim, collected: { business: true } as DaySnapshot['collected'] });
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

  // Tổng quan kinh doanh (console/*) — không chặn: lỗi chỉ ghi nhận, vẫn giữ snapshot
  try {
    if (await hasQerpAuth()) {
      const business = await scrapeBusinessOverview();
      await collectBusinessOverview(business);
    }
  } catch (e) {
    const msg = `Tổng quan KD (console): ${(e as Error).message}`;
    errors.push(msg);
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
