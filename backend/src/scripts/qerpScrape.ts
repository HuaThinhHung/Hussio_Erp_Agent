/**
 * qerp:scrape — Quét tồn kho Q-ERP thủ công (cần đã chạy qerp:login).
 * Chạy:  npm run qerp:scrape
 */
import '../loadEnv';
import { scrapeInventory } from '../lib/qerpScraper';
import { collectInventory } from '../services/collectService';

(async () => {
  console.log('🔎 Đang quét tồn kho Q-ERP...');
  const inv = await scrapeInventory();
  await collectInventory(inv);
  console.log(`✅ Xong: ${inv.totalSkus} SKU · khả dụng ${inv.totalAvailable.toLocaleString('vi-VN')} · ${inv.lowStockCount} SKU cảnh báo`);
  console.log('   Dữ liệu đã lưu vào snapshot hôm nay (dashboard sẽ hiển thị).');
  process.exit(0);
})().catch((e) => { console.error('❌ Lỗi quét:', e.message); process.exit(1); });
