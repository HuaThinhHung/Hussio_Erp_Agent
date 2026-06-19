'use client';

import { useState, useEffect } from 'react';
import {
  ShoppingCart, Sparkles, Download, Wallet, PackageX, TrendingUp, RotateCw, Lightbulb,
} from '@/components/ui/icons';
import {
  getPurchaseAdvisory, getProfitLoss,
  PurchaseAdvisory, AdvisorItem, AdvisorAction, ProfitLoss,
} from '@/lib/api';
import QerpConnect from './QerpConnect';
import { cn } from '@/lib/utils';

interface AdvisorTabProps {
  onAskAI: (prompt: string) => void;
}

function vndShort(n: number): string {
  if (!n) return '0';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return n.toLocaleString('vi-VN');
}
const numVN = (n: number) => (n ?? 0).toLocaleString('vi-VN');
const fmtDays = (d: number) => (!d || d >= 999 ? '—' : `${numVN(Math.round(d))} ngày`);

const ACTION_META: Record<AdvisorAction, { label: string; cls: string }> = {
  BUY_URGENT: { label: 'NHẬP GẤP', cls: 'bg-rose-500/15 text-rose-400 border border-rose-500/30' },
  BUY:        { label: 'NÊN NHẬP', cls: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' },
  LIQUIDATE:  { label: 'XẢ HÀNG',  cls: 'bg-amber-500/15 text-amber-400 border border-amber-500/30' },
  WATCH:      { label: 'THEO DÕI', cls: 'bg-sky-500/15 text-sky-400 border border-sky-500/30' },
  HOLD:       { label: 'GIỮ',      cls: 'bg-[#272735] text-[#c3c3cc] border border-white/10' },
};

export default function AdvisorTab({ onAskAI }: AdvisorTabProps) {
  const [data, setData] = useState<PurchaseAdvisory | null>(null);
  const [pl, setPl]     = useState<ProfitLoss | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const [adv, plRes] = await Promise.allSettled([getPurchaseAdvisory(), getProfitLoss()]);
    if (adv.status === 'fulfilled' && adv.value?.success) setData(adv.value.data);
    if (plRes.status === 'fulfilled' && plRes.value?.success) setPl(plRes.value.data);
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    fetchData();
    const iv = setInterval(() => fetchData(true), 5 * 60 * 1000);
    const onFocus = () => fetchData(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, []);

  const exportCsv = () => {
    if (!data) return;
    const head = ['Mã', 'Tên', 'Màu', 'Size', 'Tồn', 'Đang về', 'Bán/ngày', 'Còn(ngày)', 'SL nên nhập', 'Giá vốn', 'Thành tiền', 'Lý do'];
    const rows = data.buyList.map((i) => [
      i.productCode, i.productName, i.color ?? '', i.size ?? '',
      i.availableQty, i.onwayQty, i.avgDailySales.toFixed(1),
      i.daysLeft >= 999 ? '' : Math.round(i.daysLeft), i.suggestedQty, i.costPrice, i.buyValue,
      i.reason.replace(/[\r\n]+/g, ' '),
    ]);
    const csv = [head, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `goi-y-nhap-hang-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  };

  const askAI = () => {
    if (!data) return;
    const k = data.kpi;
    onAskAI(
      `Dựa trên gợi ý nhập hàng tự động: ${k.buyCount} mã cần nhập (vốn ~${vndShort(k.buyValue)}đ), ` +
      `${k.liquidateCount} mã nên xả (vốn đọng ~${vndShort(k.liquidateValue)}đ), vòng quay tồn kho ${k.turnover} lần/tháng. ` +
      `Hãy tư vấn: nên ưu tiên nhập nhóm hàng nào trước với ngân sách hạn chế, cách xử lý hàng tồn đọng, ` +
      `và 2-3 ý tưởng tăng doanh thu tháng tới từ cơ cấu hàng hiện có.`
    );
  };

  const turnoverDays = data && data.kpi.turnover > 0 ? Math.round(30 / data.kpi.turnover) : 0;

  return (
    <div className="space-y-5">
      <QerpConnect onScraped={() => fetchData(true)} />

      {loading ? (
        <>
          <div className="skeleton h-28 rounded-xl" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
          <div className="skeleton h-72 rounded-xl" />
        </>
      ) : !data ? (
        <div className="glass-panel p-10 text-center max-w-xl mx-auto">
          <ShoppingCart strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#ededf3] font-display">Chưa có gợi ý nhập hàng</h3>
          <p className="text-sm text-[#c3c3cc] mt-1.5 leading-relaxed">
            Cần dữ liệu tồn kho Q-ERP. Dùng thanh phía trên: bấm <strong>“Đăng nhập Q-ERP”</strong> rồi <strong>“Quét ngay”</strong>.
          </p>
        </div>
      ) : (
        <>
          {/* Hero */}
          <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#1e1e2a] to-[#171721] p-6 shadow-[0_10px_30px_rgba(0,0,0,.35)]">
            <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="text-[12px] text-[#cdddff] font-semibold">Gợi Ý Nhập Hàng · tự động từ tồn kho</span>
                <h1 className="text-2xl font-bold font-display text-white mt-1 tracking-tightish">
                  {numVN(data.kpi.buyCount)} mã nên nhập · {numVN(data.kpi.liquidateCount)} mã nên xả
                </h1>
                <p className="text-sm text-[#c3c3cc] mt-1 leading-relaxed max-w-lg">
                  Tính theo tốc độ bán + thời gian nhập hàng ({data.params.leadTimeDays}+{data.params.safetyDays} ngày), trữ đủ bán ~{data.params.targetCoverDays} ngày. Không cần AI — chạy ngay.
                </p>
                {data.generatedAt && (
                  <div className="flex items-center gap-1.5 mt-2 text-[12px] text-[#cdddff] font-medium">
                    <TrendingUp strokeWidth={1.75} className="w-3.5 h-3.5" />
                    Theo dữ liệu kho lúc {new Date(data.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                  </div>
                )}
              </div>
              <div className="flex gap-2 flex-wrap">
                <button onClick={exportCsv}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-all border border-white/15 text-[#ededf3] hover:bg-[#272735]">
                  <Download strokeWidth={1.75} className="w-3.5 h-3.5" /> Xuất danh sách nhập (CSV)
                </button>
                <button onClick={askAI}
                  className="flex items-center gap-2 bg-[#5266eb] hover:brightness-110 text-white px-4 py-2.5 rounded-md text-xs font-semibold transition-all">
                  <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> AI tư vấn sâu
                </button>
              </div>
            </div>
          </div>

          {/* KPI */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 stagger-in">
            <Kpi icon={<ShoppingCart strokeWidth={1.75} className="w-4 h-4" />} label="Vốn cần để nhập"
              value={vndShort(data.kpi.buyValue) + ' đ'} sub={`${numVN(data.kpi.buyCount)} mã cần nhập`} valueClass="text-emerald-400" />
            <Kpi icon={<PackageX strokeWidth={1.75} className="w-4 h-4" />} label="Vốn đọng nên xả"
              value={vndShort(data.kpi.liquidateValue) + ' đ'} sub={`${numVN(data.kpi.liquidateCount)} mã bán chậm`} valueClass="text-rose-400" />
            <Kpi icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4" />} label="Vòng quay tồn kho"
              value={data.kpi.turnover > 0 ? `${data.kpi.turnover} lần/th` : '—'}
              sub={turnoverDays ? `≈ ${numVN(turnoverDays)} ngày tồn` : 'chưa đủ dữ liệu'} valueClass="text-[#ededf3]" />
            <Kpi icon={<Wallet strokeWidth={1.75} className="w-4 h-4" />} label="Biên lợi nhuận tháng"
              value={pl ? `${pl.totals.marginPct}%` : '—'}
              sub={pl ? `LN ${vndShort(pl.totals.profit)}đ` : 'từ Google Sheet'} valueClass={pl && pl.totals.marginPct >= 0 ? 'text-emerald-400' : 'text-rose-400'} />
          </div>

          {/* Bảng Nên nhập */}
          <AdvisorTable
            title="Nên nhập" subtitle="Sắp hết nhưng đang bán tốt — ưu tiên nhập"
            icon={<ShoppingCart strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />}
            accent="border-t-emerald-400" items={data.buyList} mode="buy" />

          {/* Bảng Nên xả */}
          <AdvisorTable
            title="Nên xả / giảm giá" subtitle="Tồn lâu, gần như không bán — giải phóng vốn đọng"
            icon={<PackageX strokeWidth={1.75} className="w-4 h-4 text-amber-400" />}
            accent="border-t-amber-400" items={data.liquidateList} mode="liquidate" />

          <p className="text-[12px] text-[#c3c3cc] flex items-start gap-1.5 px-1">
            <Lightbulb strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Gợi ý mang tính tham khảo (tính theo tốc độ bán 30 ngày). Bấm “AI tư vấn sâu” để Claude phân tích kỹ hơn theo mùa vụ &amp; ngân sách.
          </p>
        </>
      )}
    </div>
  );
}

function AdvisorTable({ title, subtitle, icon, accent, items, mode }: {
  title: string; subtitle: string; icon: React.ReactNode; accent: string; items: AdvisorItem[]; mode: 'buy' | 'liquidate';
}) {
  return (
    <div className={cn('glass-panel p-5 border-t-2', accent)}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {icon}
          <div>
            <h3 className="text-sm font-bold text-[#ededf3] leading-tight">{title}</h3>
            <p className="text-[12px] text-[#c3c3cc] leading-tight mt-0.5">{subtitle}</p>
          </div>
        </div>
        <span className="text-[12px] font-semibold text-[#c3c3cc] bg-[#272735] border border-white/10 px-2 py-0.5 rounded-full">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-sm text-[#c3c3cc]">Không có mã nào trong nhóm này — kho đang ổn.</div>
      ) : (
        <>
        <div className="hidden md:block overflow-x-auto max-h-[440px] overflow-y-auto scrollbar-thin -mx-1 px-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-[#1e1e2a] z-10">
              <tr className="border-b border-white/10 text-[11px] text-[#c3c3cc]">
                <th className="py-2 pr-2 font-semibold">Mã / Tên</th>
                <th className="py-2 px-2 font-semibold text-center">Đề xuất</th>
                {mode === 'buy' ? (
                  <><Th>Tồn</Th><Th>Bán/ngày</Th><Th>Còn</Th><Th>SL nhập</Th></>
                ) : (
                  <><Th>Tồn</Th><Th>Vốn đọng</Th><Th>Tuổi</Th></>
                )}
                <th className="py-2 pl-2 font-semibold min-w-[200px]">Lý do</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {items.map((it, idx) => (
                <tr key={it.productCode + idx} className="border-b border-white/10 hover:bg-[#272735] align-top">
                  <td className="py-2 pr-2 max-w-[200px]">
                    <div className="font-semibold text-[#ededf3] text-[13px]">{it.productCode}</div>
                    <div className="text-[12px] text-[#c3c3cc] truncate" title={it.productName}>{it.productName}</div>
                  </td>
                  <td className="py-2 px-2 text-center">
                    <span className={cn('inline-block text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap', ACTION_META[it.action].cls)}>
                      {ACTION_META[it.action].label}
                    </span>
                  </td>
                  {mode === 'buy' ? (
                    <>
                      <Td className={it.availableQty <= 0 ? 'text-rose-400 font-bold' : ''}>{numVN(it.availableQty)}</Td>
                      <Td>{it.avgDailySales.toFixed(1)}</Td>
                      <Td className="text-amber-400 font-medium">{fmtDays(it.daysLeft)}</Td>
                      <Td strong className="text-emerald-400">{numVN(it.suggestedQty)}</Td>
                    </>
                  ) : (
                    <>
                      <Td>{numVN(it.availableQty)}</Td>
                      <Td strong className="text-rose-400">{vndShort(it.stockValue)}</Td>
                      <Td>{it.ageDays ? `${numVN(it.ageDays)}N` : '—'}</Td>
                    </>
                  )}
                  <td className="py-2 pl-2 text-[12px] text-[#c3c3cc] leading-snug">{it.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* ── Mobile: thẻ xếp dọc ────────────────────────── */}
        <div className="md:hidden space-y-2.5 max-h-[460px] overflow-y-auto scrollbar-thin -mx-1 px-1">
          {items.map((it, idx) => (
            <div key={it.productCode + idx} className="border border-white/10 rounded-lg p-3 bg-[#1e1e2a] active:bg-[#272735]">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[#ededf3] text-[13px]">{it.productCode}</div>
                  <div className="text-[12px] text-[#c3c3cc] truncate" title={it.productName}>{it.productName}</div>
                </div>
                <span className={cn('shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap', ACTION_META[it.action].cls)}>
                  {ACTION_META[it.action].label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center mb-2">
                {mode === 'buy' ? (
                  <>
                    <CardStat label="Tồn" value={numVN(it.availableQty)} cls={it.availableQty <= 0 ? 'text-rose-400' : 'text-[#ededf3]'} />
                    <CardStat label="Bán/ngày" value={it.avgDailySales.toFixed(1)} />
                    <CardStat label="Còn" value={fmtDays(it.daysLeft)} cls="text-amber-400" />
                    <CardStat label="SL nhập" value={numVN(it.suggestedQty)} cls="text-emerald-400" />
                  </>
                ) : (
                  <>
                    <CardStat label="Tồn" value={numVN(it.availableQty)} />
                    <CardStat label="Vốn đọng" value={vndShort(it.stockValue)} cls="text-rose-400" />
                    <CardStat label="Tuổi" value={it.ageDays ? `${numVN(it.ageDays)}N` : '—'} />
                    <div />
                  </>
                )}
              </div>
              <p className="text-[12px] text-[#c3c3cc] leading-snug">{it.reason}</p>
            </div>
          ))}
        </div>
        </>
      )}
    </div>
  );
}

const CardStat = ({ label, value, cls }: { label: string; value: string; cls?: string }) => (
  <div className="bg-[#272735] rounded-md py-1.5 px-1">
    <div className="text-[9px] text-[#c3c3cc] leading-tight">{label}</div>
    <div className={cn('text-[13px] font-bold leading-tight mt-0.5', cls ?? 'text-[#ededf3]')}>{value}</div>
  </div>
);

const Th = ({ children }: { children: React.ReactNode }) => <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">{children}</th>;
const Td = ({ children, strong, className }: { children: React.ReactNode; strong?: boolean; className?: string }) => (
  <td className={cn('py-2 px-2 text-right whitespace-nowrap', strong ? 'font-semibold text-[#ededf3]' : 'text-[#c3c3cc]', className)}>{children}</td>
);

function Kpi({ icon, label, value, sub, valueClass }: {
  icon: React.ReactNode; label: string; value: string; sub: string; valueClass: string;
}) {
  return (
    <div className="glass-panel p-5">
      <div className="flex justify-between items-start">
        <span className="text-[12px] font-semibold text-[#c3c3cc] leading-tight">{label}</span>
        <span className="bg-[#272735] w-8 h-8 rounded-md flex items-center justify-center border border-white/10 text-[#c3c3cc] shrink-0">{icon}</span>
      </div>
      <div className={cn('text-xl font-bold font-display mt-3 tracking-tightish', valueClass)}>{value}</div>
      <div className="text-[12px] text-[#c3c3cc] mt-1.5 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-[#70707d]" />{sub}
      </div>
    </div>
  );
}
