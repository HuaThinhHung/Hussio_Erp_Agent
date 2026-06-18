/**
 * ============================================================
 * dataHealthService.ts — "Sức khỏe dữ liệu" (tự bắt số liệu cũ/đứt)
 * ============================================================
 * Tự kiểm tra & cảnh báo các vấn đề dữ liệu mà trước đây phải dò tay:
 *  • Hôm nay đã quét tồn kho chưa? (độ tươi)
 *  • Doanh thu có bị "đứng số" nhiều ngày (nghi sai tab/Sheet chưa cập nhật)?
 *  • Tổng quan KD (console) đã quét & ánh xạ chưa?
 *  • Snapshot có bị đứt quãng nhiều ngày (máy off)?
 *  • Bộ não AI chạy lần gần nhất khi nào?
 * ============================================================
 */
import {
  getLatestInventorySnapshot, getLatestBusinessSnapshot, getLatestBrainSnapshot,
  getRecentSnapshots, listSnapshotDates, getScrapeLog, todayVN,
} from './storageService';

export type HealthStatus = 'ok' | 'warn' | 'error';

export interface HealthItem {
  key:    string;
  label:  string;
  status: HealthStatus;
  detail: string;
  lastUpdated?: string;
}
export interface DataHealth {
  generatedAt: string;
  overall:     HealthStatus;
  items:       HealthItem[];
}

const WORST = (a: HealthStatus, b: HealthStatus): HealthStatus =>
  a === 'error' || b === 'error' ? 'error' : a === 'warn' || b === 'warn' ? 'warn' : 'ok';

/** YYYY-MM-DD trừ đi n ngày (theo lịch UTC, đủ chính xác cho mốc ngày) */
function dateMinus(ymd: string, n: number): string {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export async function buildDataHealth(): Promise<DataHealth> {
  const today = todayVN();
  const items: HealthItem[] = [];

  const [invSnap, bizSnap, brainSnap, recent, dates, log] = await Promise.all([
    getLatestInventorySnapshot(),
    getLatestBusinessSnapshot(),
    getLatestBrainSnapshot(),
    getRecentSnapshots(10),
    listSnapshotDates(),
    getScrapeLog(5),
  ]);

  // 1) Độ tươi tồn kho
  {
    const inv = invSnap?.inventory;
    const scrapedDay = invSnap?.scrapedAt ? invSnap.scrapedAt.slice(0, 10) : null; // ISO ~ngày UTC; đủ để so "hôm nay"
    const scrapedDate = invSnap?.date ?? null;
    let status: HealthStatus = 'error';
    let detail = 'Chưa có snapshot tồn kho nào.';
    if (inv && scrapedDate) {
      if (scrapedDate === today) { status = 'ok'; detail = `Đã quét hôm nay · ${inv.totalSkus} SKU.`; }
      else if (scrapedDate === dateMinus(today, 1)) { status = 'warn'; detail = `Lần quét gần nhất: hôm qua (${scrapedDate}) · ${inv.totalSkus} SKU. Hôm nay chưa có.`; }
      else { status = 'error'; detail = `Quét cũ: ${scrapedDate} · ${inv.totalSkus} SKU. Quá hạn — kiểm tra phiên Q-ERP/app.`; }
    }
    const lastFail = log.find((e) => !e.success);
    if (lastFail && status === 'ok') { status = 'warn'; detail += ` (có lần quét lỗi gần đây: ${(lastFail.errors || [])[0] || ''})`; }
    void scrapedDay;
    items.push({ key: 'inventory', label: 'Tồn kho Q-ERP', status, detail, lastUpdated: invSnap?.scrapedAt });
  }

  // 2) Doanh thu — "đứng số" nhiều ngày liên tiếp?
  {
    const revSnaps = recent.filter((s) => s.revenue && (s.revenue.actualGMV ?? 0) > 0);
    const latestRev = revSnaps.length ? revSnaps[revSnaps.length - 1].revenue! : null;
    let status: HealthStatus = 'ok';
    let detail = latestRev ? `${latestRev.month}: ${(latestRev.actualGMV / 1e9).toFixed(2)} tỷ.` : 'Chưa đọc được doanh thu.';
    if (!latestRev) status = 'warn';
    else {
      // đếm số ngày CUỐI có cùng actualGMV (cùng tháng) → nghi đứng số
      const month = latestRev.month;
      const sameMonth = revSnaps.filter((s) => s.revenue!.month === month).map((s) => s.revenue!.actualGMV);
      let streak = 1;
      for (let i = sameMonth.length - 2; i >= 0; i--) { if (sameMonth[i] === sameMonth[sameMonth.length - 1]) streak++; else break; }
      if (streak >= 3) {
        status = 'warn';
        detail = `${month}: ${(latestRev.actualGMV / 1e9).toFixed(2)} tỷ — KHÔNG đổi ${streak} ngày liên tiếp (nghi sai tab tháng / Sheet chưa cập nhật).`;
      }
    }
    items.push({ key: 'revenue', label: 'Doanh thu (Google Sheet)', status, detail });
  }

  // 3) Tổng quan KD (console)
  {
    let status: HealthStatus = 'warn';
    let detail = 'Chưa quét tổng quan KD (console). Bấm "Quét tổng quan".';
    const biz = bizSnap?.business;
    if (biz) {
      const fresh = bizSnap!.date === today || bizSnap!.date === dateMinus(today, 1);
      if (biz.note) { status = 'warn'; detail = `Đã bắt ${biz.capturedEndpoints.length} endpoint nhưng ánh xạ trường chưa chốt (best-effort).`; }
      else if (!fresh) { status = 'warn'; detail = `Có dữ liệu nhưng cũ (${bizSnap!.date}).`; }
      else { status = 'ok'; detail = `${biz.capturedEndpoints.length} nguồn, cập nhật ${bizSnap!.date}.`; }
    }
    items.push({ key: 'business', label: 'Tổng quan KD (console)', status, detail, lastUpdated: bizSnap?.business?.scrapedAt });
  }

  // 4) Liên tục snapshot (13 ngày gần nhất, không tính hôm nay)
  {
    const have = new Set(dates);
    const missing: string[] = [];
    for (let i = 1; i <= 13; i++) { const d = dateMinus(today, i); if (!have.has(d)) missing.push(d); }
    let status: HealthStatus = 'ok';
    let detail = `Đủ dữ liệu 13 ngày gần nhất.`;
    if (missing.length >= 5) { status = 'warn'; detail = `Thiếu ${missing.length}/13 ngày (máy/app không chạy): ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}. Bật 24/7 để liền mạch.`; }
    else if (missing.length > 0) { status = 'ok'; detail = `Thiếu ${missing.length}/13 ngày (chấp nhận được).`; }
    items.push({ key: 'continuity', label: 'Liên tục dữ liệu', status, detail });
  }

  // 5) Bộ não AI
  {
    const brain = brainSnap?.brain;
    const status: HealthStatus = brain ? 'ok' : 'warn';
    const detail = brain ? `Chẩn đoán gần nhất: ${brain.dataAsOf} (${brain.health}).` : 'Chưa tạo chẩn đoán — bấm "Chẩn đoán ngay".';
    items.push({ key: 'brain', label: 'Bộ não AI', status, detail, lastUpdated: brain?.generatedAt });
  }

  const overall = items.reduce<HealthStatus>((acc, it) => WORST(acc, it.status), 'ok');
  return { generatedAt: new Date().toISOString(), overall, items };
}

/** Tóm tắt các cảnh báo (warn/error) cho Telegram — rỗng nếu mọi thứ OK. */
export async function dataHealthAlertText(): Promise<string> {
  const h = await buildDataHealth();
  const bad = h.items.filter((i) => i.status !== 'ok');
  if (!bad.length) return '';
  const lines = ['🩺 *SỨC KHỎE DỮ LIỆU — cần chú ý*', ''];
  for (const i of bad) lines.push(`${i.status === 'error' ? '🔴' : '🟠'} *${i.label}*: ${i.detail}`);
  return lines.join('\n');
}
