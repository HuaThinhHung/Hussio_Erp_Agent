/**
 * ============================================================
 * anomalyService.ts — Phát hiện BẤT THƯỜNG so lịch sử (Phase 7 · P4)
 * ============================================================
 * Tính bằng CÔNG THỨC (z-score + ngưỡng) trên chuỗi snapshot — KHÔNG cần AI.
 * Hai tầng:
 *  • KPI toàn kho: vốn đọng, số SKU sắp hết, hàng chậm, doanh thu/ngày.
 *  • Từng SKU: bán tăng vọt (sắp cháy), mới rơi vào vốn đọng, tụt tồn nhanh.
 *
 * Trả Anomaly[] đã xếp theo mức nghiêm trọng → brainService & Telegram dùng lại.
 * ============================================================
 */
import { Anomaly } from './storageService';
import { getDailyKpiSeries, getSkuDeltas, mean, stdDev, zScore, DailyKpi } from './historyService';
import { logger } from '../lib/logger';

const fmt = (n: number) => Math.round(n).toLocaleString('vi-VN') + 'đ';
const sevFromZ = (z: number): 'high' | 'medium' | 'low' =>
  Math.abs(z) >= 3 ? 'high' : Math.abs(z) >= 2 ? 'medium' : 'low';

interface KpiSpec {
  metric: string;
  label: string;
  pick: (k: DailyKpi) => number | null;
  watch: 'up' | 'down';   // hướng ĐÁNG LO
  minRelChange?: number;  // % thay đổi tối thiểu so nền để báo (lọc nhiễu)
  money?: boolean;
}

const KPI_SPECS: KpiSpec[] = [
  { metric: 'deadStockValue', label: 'Vốn đọng (hàng chậm)', pick: (k) => k.deadStockValue, watch: 'up', minRelChange: 0.08, money: true },
  { metric: 'lowStockCount',  label: 'Số SKU sắp hết',        pick: (k) => k.lowStockCount,  watch: 'up', minRelChange: 0.2 },
  { metric: 'slowCount',      label: 'Số mã bán chậm',        pick: (k) => k.slowCount,      watch: 'up', minRelChange: 0.1 },
  { metric: 'revenueDay',     label: 'Doanh thu trong ngày',  pick: (k) => k.revenueDay,     watch: 'down', minRelChange: 0.25, money: true },
];

function detectKpiAnomalies(series: DailyKpi[]): Anomaly[] {
  const out: Anomaly[] = [];
  for (const spec of KPI_SPECS) {
    // chuỗi giá trị hợp lệ (bỏ null); KPI tồn kho chỉ tính ngày có inventory
    let vals = series
      .filter((k) => (spec.metric === 'revenueDay' ? true : k.hasInventory))
      .map(spec.pick)
      .filter((v): v is number => v != null);
    // revenueDay: bỏ ngày = 0 (thường do snapshot chưa cập nhật GMV) để không đầu độc nền
    if (spec.metric === 'revenueDay') vals = vals.filter((v) => v > 0);
    if (vals.length < 5) continue; // cần đủ nền để z-score có nghĩa

    const latest = vals[vals.length - 1];
    const baseline = vals.slice(0, -1);
    const base = mean(baseline);
    if (base <= 0 && latest <= 0) continue;
    const z = zScore(latest, baseline);
    const relChange = base > 0 ? (latest - base) / base : 0;

    const isUp = latest > base;
    const concerning = spec.watch === 'up' ? isUp : !isUp;
    if (!concerning) continue;
    if (Math.abs(z) < 2) continue;
    if (spec.minRelChange && Math.abs(relChange) < spec.minRelChange) continue;

    const dir: 'up' | 'down' = isUp ? 'up' : 'down';
    const pct = Math.round(Math.abs(relChange) * 100);
    const valStr = spec.money ? fmt(latest) : Math.round(latest).toLocaleString('vi-VN');
    const baseStr = spec.money ? fmt(base) : Math.round(base).toLocaleString('vi-VN');

    out.push({
      id:        `kpi:${spec.metric}:${dir}`,
      scope:     'kpi',
      metric:    spec.metric,
      severity:  sevFromZ(z),
      direction: dir,
      title:     `${spec.label} ${dir === 'up' ? 'tăng' : 'giảm'} bất thường (${pct}%)`,
      detail:    `Hiện ${valStr} so với nền ~${baseStr} (z=${z.toFixed(1)}).`,
      value:     Math.round(latest),
      baseline:  Math.round(base),
      zScore:    Math.round(z * 10) / 10,
    });
  }
  return out;
}

async function detectSkuAnomalies(): Promise<Anomaly[]> {
  const res = await getSkuDeltas(3);
  if (!res) return [];
  const out: Anomaly[] = [];

  for (const d of res.deltas) {
    const name = `${d.productCode}${d.color ? ' ' + d.color : ''}${d.size ? ' ' + d.size : ''}`;

    // 1) Bán TĂNG VỌT + tồn còn ít → nguy cơ cháy hàng
    if (d.velChangePct != null && d.velChangePct >= 120 && d.velNow >= 1 && d.daysLeft > 0 && d.daysLeft <= 12) {
      out.push({
        id: `sku:spike:${d.productCode}:${d.size ?? ''}`, scope: 'sku', metric: 'velocity', productCode: d.productCode,
        severity: d.daysLeft <= 7 ? 'high' : 'medium', direction: 'up',
        title: `${name} bán tăng vọt — sắp cháy hàng`,
        detail: `Tốc độ bán +${d.velChangePct}% (còn ~${Math.round(d.daysLeft)} ngày, tồn ${d.availableNow}). Cân nhắc nhập gấp.`,
        value: Math.round(d.velNow * 10) / 10, baseline: Math.round(d.velPrev * 10) / 10,
      });
    }

    // 2) MỚI rơi vào vốn đọng (tag chuyển sang slow)
    if (d.tagNow === 'slow' && d.tagPrev && d.tagPrev !== 'slow' && d.stockValueNow > 0) {
      out.push({
        id: `sku:newslow:${d.productCode}:${d.size ?? ''}`, scope: 'sku', metric: 'deadstock', productCode: d.productCode,
        severity: d.stockValueNow >= 5_000_000 ? 'medium' : 'low', direction: 'up',
        title: `${name} vừa thành hàng chậm`,
        detail: `Chuyển từ "${d.tagPrev}" → "ế", vốn đọng ${fmt(d.stockValueNow)}. Cân nhắc xả sớm.`,
        value: Math.round(d.stockValueNow), baseline: 0,
      });
    }
  }

  // ưu tiên cháy hàng trước, vốn đọng sau; giới hạn để không tràn
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 12);
}

/** Phát hiện toàn bộ bất thường (KPI + SKU), xếp theo mức nghiêm trọng. */
export async function detectAnomalies(): Promise<Anomaly[]> {
  try {
    const series = await getDailyKpiSeries(14);
    const [kpi, sku] = [detectKpiAnomalies(series), await detectSkuAnomalies()];
    const rank = { high: 0, medium: 1, low: 2 };
    const all = [...kpi, ...sku].sort((a, b) => rank[a.severity] - rank[b.severity]);
    logger.info(`[Anomaly] Phát hiện ${all.length} bất thường (${kpi.length} KPI + ${sku.length} SKU).`);
    return all;
  } catch (e) {
    logger.error(`[Anomaly] Lỗi: ${(e as Error).message}`);
    return [];
  }
}
