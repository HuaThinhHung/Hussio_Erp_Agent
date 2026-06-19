/**
 * ============================================================
 * sizeCurveService.ts — PHÂN TÍCH SIZE CURVE (đặc thù thời trang)
 * ============================================================
 * Vấn đề ngành thời trang: 1 mã + 1 màu bán chạy nhưng BỊ "GÃY SIZE"
 * (cạn/thiếu size S/M/L trong khi size khác còn nhiều) → MẤT DOANH SỐ:
 * khách muốn size đó nhưng hết, bỏ đi.
 *
 * Service này gom SKU theo DÒNG (mã gốc, vd "442-9" → "442") + MÀU, dựng
 * phân bố theo SIZE, rồi phát hiện size "gãy" trên những mã ĐANG bán.
 * Chỉ tính từ snapshot tồn kho có sẵn — KHÔNG quét Q-ERP.
 * ============================================================
 */
import { getLatestInventorySnapshot, InventoryItem } from './storageService';
import { classifyGroup } from '../lib/categoryClassifier';

export interface SizeCell {
  size:      string;
  available: number;
  onway:     number;
  sold30:    number;
}
export interface BrokenSize {
  size:   string;
  reason: 'missing' | 'out' | 'low';  // không có size / hết hẳn / còn rất ít
}
export interface SizeCurveGroup {
  lineCode:    string;       // mã gốc (442)
  name:        string;       // tên dòng (SƠ MI HATON)
  color:       string;
  category:    string;       // nhóm hàng suy từ tên
  sizes:       SizeCell[];   // các size HIỆN CÓ, sắp theo thứ tự size
  brokenSizes: BrokenSize[]; // size gãy/cạn (so với dải size của cả dòng)
  soldTotal:   number;       // tổng sold30 của (dòng+màu)
  availTotal:  number;       // tổng tồn khả dụng
  severity:    'high' | 'medium' | 'low';
}
export interface SizeCurveResult {
  generatedAt:  string;
  snapshotDate: string | null;
  summary: {
    groupsAnalyzed:   number;  // số (dòng+màu) có size, đang bán
    groupsWithBroken: number;  // trong đó bị gãy size
    atRiskSold30:     number;  // tổng sold30 của các nhóm bị gãy (cầu đang có nhưng thiếu size)
    highSeverity:     number;
  };
  groups: SizeCurveGroup[];
}

// Thứ tự size chuẩn để hiển thị & xác định size "core" (cầu cao)
const SIZE_RANK: Record<string, number> = {
  XS: 1, S: 2, M: 3, L: 4, XL: 5, '2XL': 6, XXL: 6, '3XL': 7, XXXL: 7, '4XL': 8, XXXXL: 8,
  FREE: 20, FREESIZE: 20, 'FREE SIZE': 20,
};
const CORE_SIZES = new Set(['S', 'M', 'L', 'XL']); // size cầu cao nhất → gãy = đau nhất

function normSize(s: string): string {
  return (s || '').trim().toUpperCase().replace(/\s+/g, '');
}
function sizeRank(s: string): number {
  const u = normSize(s);
  if (SIZE_RANK[u] != null) return SIZE_RANK[u];
  const n = parseInt(u, 10);
  if (!isNaN(n)) return 100 + n; // size số (28,29,30...) xếp sau size chữ
  return 50;
}
function baseCode(code: string): string {
  const i = (code || '').indexOf('-');
  return i > 0 ? code.slice(0, i) : (code || '');
}
function lineNameOf(items: InventoryItem[]): string {
  const name = items[0]?.productName || '';
  // tên dòng = phần trước " - " (vd "SƠ MI HATON - XXL - XANH ĐEN" → "SƠ MI HATON")
  return name.split(' - ')[0].trim() || name;
}

/**
 * Phân tích size curve từ snapshot tồn kho mới nhất.
 * @param opts.minSold30  ngưỡng coi (dòng+màu) là "đang bán" (mặc định 1)
 * @param opts.lowThreshold tồn (available+onway) ≤ ngưỡng → coi như cạn (mặc định 2)
 * @param opts.productCode lọc theo 1 mã gốc (vd "442")
 * @param opts.limit số nhóm trả về (mặc định 40, sắp theo mức nghiêm trọng)
 */
export async function analyzeSizeCurve(opts: {
  minSold30?: number; lowThreshold?: number; productCode?: string; limit?: number;
} = {}): Promise<SizeCurveResult> {
  const minSold30    = opts.minSold30 ?? 1;
  const lowThreshold = opts.lowThreshold ?? 2;
  const limit        = opts.limit ?? 40;
  const filterBase   = opts.productCode ? baseCode(opts.productCode) : null;

  const snap = await getLatestInventorySnapshot();
  const items = (snap?.inventory?.items ?? []).filter((it) => it.size && it.size.trim());

  // Gom theo dòng (mã gốc) → mọi item của dòng (mọi màu/size)
  const byLine = new Map<string, InventoryItem[]>();
  for (const it of items) {
    const line = baseCode(it.productCode);
    if (filterBase && line !== filterBase) continue;
    (byLine.get(line) ?? byLine.set(line, []).get(line)!).push(it);
  }

  const groups: SizeCurveGroup[] = [];

  for (const [lineCode, lineItems] of byLine) {
    const name = lineNameOf(lineItems);
    const category = classifyGroup(name, lineCode);

    // Dải size CHUẨN của cả dòng = mọi size từng xuất hiện ở MỌI màu của dòng
    const lineSizes = Array.from(new Set(lineItems.map((it) => normSize(it.size!))))
      .sort((a, b) => sizeRank(a) - sizeRank(b));

    // Gom theo màu
    const byColor = new Map<string, InventoryItem[]>();
    for (const it of lineItems) {
      const c = (it.color || '—').trim() || '—';
      (byColor.get(c) ?? byColor.set(c, []).get(c)!).push(it);
    }

    for (const [color, colorItems] of byColor) {
      // Phân bố theo size hiện có của (dòng+màu)
      const cellMap = new Map<string, SizeCell>();
      for (const it of colorItems) {
        const sz = normSize(it.size!);
        const cur = cellMap.get(sz) ?? { size: sz, available: 0, onway: 0, sold30: 0 };
        cur.available += it.availableQty ?? 0;
        cur.onway     += it.onwayQty ?? 0;
        cur.sold30    += it.sold30 ?? 0;
        cellMap.set(sz, cur);
      }
      const sizes = Array.from(cellMap.values()).sort((a, b) => sizeRank(a.size) - sizeRank(b.size));
      const soldTotal  = sizes.reduce((s, c) => s + c.sold30, 0);
      const availTotal = sizes.reduce((s, c) => s + c.available, 0);

      // Chỉ xét nhóm ĐANG BÁN (có cầu) → gãy size mới là mất doanh số
      if (soldTotal < minSold30) continue;

      // Phát hiện size gãy: so dải size CHUẨN của dòng với (dòng+màu) này
      const brokenSizes: BrokenSize[] = [];
      for (const sz of lineSizes) {
        const cell = cellMap.get(sz);
        if (!cell) { brokenSizes.push({ size: sz, reason: 'missing' }); continue; }
        const onHand = cell.available + cell.onway;
        if (onHand <= 0)            brokenSizes.push({ size: sz, reason: 'out' });
        else if (onHand <= lowThreshold) brokenSizes.push({ size: sz, reason: 'low' });
      }

      // Mức nghiêm trọng: gãy size CORE (S/M/L/XL) trên mã bán chạy → cao
      const brokenCore = brokenSizes.some((b) => CORE_SIZES.has(b.size));
      let severity: SizeCurveGroup['severity'] = 'low';
      if (brokenSizes.length > 0) {
        if (brokenCore && soldTotal >= 5)      severity = 'high';
        else if (brokenCore || soldTotal >= 5) severity = 'medium';
        else                                    severity = 'low';
      }

      groups.push({ lineCode, name, color, category, sizes, brokenSizes, soldTotal, availTotal, severity });
    }
  }

  // Sắp: bị gãy trước, severity cao trước, rồi bán chạy trước
  const sevRank = { high: 3, medium: 2, low: 1 } as const;
  groups.sort((a, b) => {
    const ab = (b.brokenSizes.length > 0 ? 1 : 0) - (a.brokenSizes.length > 0 ? 1 : 0);
    if (ab) return ab;
    if (sevRank[b.severity] !== sevRank[a.severity]) return sevRank[b.severity] - sevRank[a.severity];
    return b.soldTotal - a.soldTotal;
  });

  const withBroken = groups.filter((g) => g.brokenSizes.length > 0);
  const result: SizeCurveResult = {
    generatedAt:  new Date().toISOString(),
    snapshotDate: snap?.date ?? null,
    summary: {
      groupsAnalyzed:   groups.length,
      groupsWithBroken: withBroken.length,
      atRiskSold30:     withBroken.reduce((s, g) => s + g.soldTotal, 0),
      highSeverity:     groups.filter((g) => g.severity === 'high').length,
    },
    groups: groups.slice(0, limit),
  };
  return result;
}
