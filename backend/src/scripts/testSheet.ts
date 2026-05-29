/* Test nhanh sheetClient (read-only). Chạy: npx ts-node src/scripts/testSheet.ts */
import { fetchRevenue, listSheetTabs, fetchSheetCsv } from '../lib/sheetClient';

(async () => {
  console.log('=== Tabs ===');
  const tabs = await listSheetTabs();
  console.log(tabs);

  console.log('\n=== Revenue tab gid=422540415 (T5-2026) ===');
  const rev = await fetchRevenue({ gid: '422540415', month: '2026-05' });
  console.log(JSON.stringify(rev, null, 2));

  console.log('\n=== Grid hàng 5-12 (debug header kênh) ===');
  const grid = await fetchSheetCsv({ gid: '422540415' });
  grid.slice(5, 13).forEach((r, i) => console.log(i + 5, JSON.stringify(r.slice(0, 16))));
})().catch((e) => { console.error('ERR', e.message); process.exit(1); });
