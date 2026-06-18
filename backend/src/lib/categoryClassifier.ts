/**
 * ============================================================
 * categoryClassifier.ts — Suy DANH MỤC từ tên sản phẩm (Phase 7 · P2)
 * ============================================================
 * Q-ERP trả field category RỖNG (0/1248). Để bộ não phân tích theo NHÓM hàng
 * (sơ mi/quần/polo/khoác/phụ kiện…), ta suy danh mục từ productName bằng từ khoá
 * tiếng Việt ngành thời trang nam công sở HUSSIO.
 *
 * Heuristic — không hoàn hảo nhưng đủ để gom nhóm & so sánh. Khi recon được
 * danh mục thật từ Q-ERP (/biz/sku_category/get_all) sẽ thay bằng số chính xác.
 * ============================================================
 */

export type ProductGroup =
  | 'Sơ mi' | 'Quần' | 'Polo' | 'Áo thun' | 'Áo khoác/Blazer'
  | 'Phụ kiện' | 'Đồ lót/Tất' | 'Khác';

const RULES: Array<{ group: ProductGroup; re: RegExp }> = [
  { group: 'Phụ kiện',        re: /(cà vạt|cavat|ca vat|thắt lưng|that lung|dây nịt|day nit|belt|nơ|ví|vi da|cặp|túi|tui|khăn|khan|kính|kinh|tie|nón|mũ|mu )/i },
  { group: 'Đồ lót/Tất',      re: /(tất|vớ|\bvo\b|lót|brief|boxer|sịp|undershirt)/i },
  { group: 'Áo khoác/Blazer', re: /(khoác|khoac|blazer|vest|veston|jacket|măng tô|mangto|cardigan|gile|gi lê|gilê)/i },
  { group: 'Polo',            re: /(polo|có cổ|co co)/i },
  { group: 'Sơ mi',          re: /(sơ ?mi|so ?mi|\bshirt\b|sm[ -]?\d)/i },
  { group: 'Áo thun',         re: /(thun|phông|phong|t-?shirt|tee\b|ba lỗ|ba lo|tank)/i },
  { group: 'Quần',            re: /(quần|quan |tây|kaki|khaki|jean|jeans|tergal|âu|au |short|sọt|sot|jogger|tregging)/i },
];

/** Suy nhóm hàng từ tên (và mã) sản phẩm. */
export function classifyGroup(productName: string, productCode = ''): ProductGroup {
  const s = `${productName} ${productCode}`.toLowerCase();
  for (const { group, re } of RULES) {
    if (re.test(s)) return group;
  }
  // "áo ..." chung chung mà chưa khớp loại nào → coi là Sơ mi (chủ lực) thì rủi ro;
  // để 'Khác' cho minh bạch.
  return 'Khác';
}

/** Gom 1 danh sách item (có productName) theo nhóm → đếm + cộng giá trị tồn. */
export function groupByCategory<T extends { productName: string; productCode?: string; stockValue?: number; tag?: string }>(
  items: T[],
): Array<{ group: ProductGroup; count: number; stockValue: number; slowCount: number }> {
  const map = new Map<ProductGroup, { count: number; stockValue: number; slowCount: number }>();
  for (const it of items) {
    const g = classifyGroup(it.productName, it.productCode ?? '');
    const cur = map.get(g) ?? { count: 0, stockValue: 0, slowCount: 0 };
    cur.count += 1;
    cur.stockValue += it.stockValue ?? 0;
    if (it.tag === 'slow') cur.slowCount += 1;
    map.set(g, cur);
  }
  return Array.from(map.entries())
    .map(([group, v]) => ({ group, ...v }))
    .sort((a, b) => b.stockValue - a.stockValue);
}
