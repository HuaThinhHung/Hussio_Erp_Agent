'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Line, ComposedChart,
} from 'recharts';
import {
  Target, TrendingUp, Percent, CalendarDays, AlertTriangle, RefreshCw, FileSpreadsheet,
} from '@/components/ui/icons';
import { getWebDashboard, WebDashboardData, WebMonthSummary } from '@/lib/api';
import { cn } from '@/lib/utils';
import ChannelDashboardSkeleton from './ChannelDashboardSkeleton';

// Module-level cache — tồn tại suốt session, tránh fetch lại khi quay về tab
let _webCache: { data: WebDashboardData; ts: number } | null = null;
const CACHE_TTL = 5 * 60 * 1000;

interface Props { onViewRaw?: () => void }

const numVN = (n: number) => (n ?? 0).toLocaleString('vi-VN');
const moneyShort = (n: number): string => {
  const v = Math.abs(n);
  if (v >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} tỷ`;
  if (v >= 1_000_000)     return `${(n / 1_000_000).toFixed(1)} tr`;
  if (v >= 1_000)         return `${(n / 1_000).toFixed(0)} k`;
  return numVN(n);
};

const STATUS_META: Record<'exceed' | 'met' | 'miss', { label: string; cls: string; dot: string }> = {
  exceed: { label: 'Vượt',      cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', dot: 'bg-emerald-500' },
  met:    { label: 'Đạt',       cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30',             dot: 'bg-sky-500' },
  miss:   { label: 'Không đạt', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',           dot: 'bg-rose-500' },
};

export default function WebDashboard({ onViewRaw }: Props) {
  const [data, setData]       = useState<WebDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [activeMonth, setActiveMonth] = useState<number | null>(null);

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getWebDashboard();
    if (res?.success && res.data) {
      _webCache = { data: res.data, ts: Date.now() };
      setData(res.data);
      setError(null);
      if (activeMonth == null) setActiveMonth(res.data.currentMonth?.month ?? null);
    } else if (!quiet) {
      setError('Không tải được dashboard.');
    }
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    if (_webCache && Date.now() - _webCache.ts < CACHE_TTL) {
      // Hiển thị cache ngay, fetch mới nền sau
      setData(_webCache.data);
      setActiveMonth(_webCache.data.currentMonth?.month ?? null);
      setLoading(false);
      fetchData(true);
    } else {
      fetchData(false);
    }
    // Realtime: làm mới mỗi 60s + khi quay lại tab
    const iv = setInterval(() => fetchData(true), 60_000);
    const onFocus = () => fetchData(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shownMonth: WebMonthSummary | null = useMemo(() => {
    if (!data) return null;
    return data.allMonths.find((m) => m.month === activeMonth) || data.currentMonth;
  }, [data, activeMonth]);

  if (loading) return <ChannelDashboardSkeleton />;
  if (error) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <AlertTriangle strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Không tải được dashboard</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">{error}</p>
      <button onClick={() => fetchData()}
        className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-3 py-1.5 rounded-md transition-colors">
        <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
      </button>
    </div>
  );
  if (!data || !shownMonth) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <FileSpreadsheet strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Chưa có dữ liệu</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">Chưa có số liệu kênh Web cho kỳ này.</p>
    </div>
  );

  const meta = STATUS_META[shownMonth.status];
  const totalDaysInMonth = new Date(2026, shownMonth.month, 0).getDate();
  const daysWithData     = shownMonth.daily.filter((d) => d.actualRev > 0).length;
  const daysLeft         = totalDaysInMonth - daysWithData;
  const gapToTarget      = Math.max(shownMonth.targetRev - shownMonth.actualRev, 0);
  const neededPerDay     = daysLeft > 0 ? Math.round(gapToTarget / daysLeft) : 0;
  const avgDoneRev       = daysWithData > 0 ? Math.round(shownMonth.actualRev / daysWithData) : 0;
  const paceMultiplier   = avgDoneRev > 0 ? Math.round((neededPerDay / avgDoneRev) * 10) / 10 : 0;

  const chartData = shownMonth.daily.map((d) => ({
    day: d.day,
    Target: d.targetRev,
    'Đã đạt': d.actualRev,
  }));

  return (
    <div className="space-y-4">
      {/* Header: chọn tháng + nút reload + nút xem file gốc */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarDays strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />
          <span className="text-[12px] text-[#c3c3cc] font-semibold">Tháng:</span>
          <div className="flex gap-1 flex-wrap">
            {data.allMonths.map((m) => (
              <button
                key={m.month}
                onClick={() => setActiveMonth(m.month)}
                className={cn(
                  'text-[12px] px-2.5 py-1 rounded-md border transition-colors font-medium',
                  m.month === shownMonth.month
                    ? 'bg-[#5266eb] text-white border-[#5266eb] hover:brightness-110'
                    : 'bg-transparent text-[#c3c3cc] border-white/15 hover:bg-[#272735]',
                )}
              >
                T{m.month}
                {m.month === data.currentMonth?.month && (
                  <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-amber-400" title="Tháng hiện tại" />
                )}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => fetchData()}
            className="text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
            <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
          </button>
          {onViewRaw && (
            <button onClick={onViewRaw}
              className="text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
              <FileSpreadsheet strokeWidth={1.75} className="w-3.5 h-3.5" /> Xem file gốc
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger-in">
        <KpiCard icon={<Target strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />}
                 label="Mục tiêu tháng" value={moneyShort(shownMonth.targetRev)}
                 sub={`${numVN(shownMonth.targetRev)} đ`} />
        <KpiCard icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />}
                 label="Đã đạt" value={moneyShort(shownMonth.actualRev)}
                 sub={`${daysWithData}/${totalDaysInMonth} ngày có data`} />
        <KpiCard icon={<Percent strokeWidth={1.75} className="w-4 h-4 text-amber-400" />}
                 label="% Đạt mục tiêu" value={`${shownMonth.pctTarget}%`}
                 badge={<span className={cn('text-[11px] font-bold px-2 py-0.5 rounded border', meta.cls)}>{meta.label}</span>} />
        <KpiCard icon={<CalendarDays strokeWidth={1.75} className="w-4 h-4 text-rose-400" />}
                 label="Còn lại" value={`${daysLeft} ngày`}
                 sub={paceMultiplier > 0
                   ? `Cần ${moneyShort(neededPerDay)}/ngày (×${paceMultiplier} hiện tại)`
                   : `Cần ${moneyShort(neededPerDay)}/ngày`} />
      </div>

      {/* Biểu đồ daily */}
      <div className="glass-panel p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Doanh thu theo ngày · {shownMonth.monthLabel}</h3>
            <p className="text-[11px] text-[#c3c3cc] mt-0.5">Cột xám = mục tiêu/ngày · Cột navy = thực đạt</p>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={280}>
          <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
            <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#70707d' }} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} interval={0} />
            <YAxis tick={{ fontSize: 11, fill: '#70707d' }} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickFormatter={(v) => moneyShort(v as number)} width={70} />
            <Tooltip formatter={(v: number) => `${numVN(v)} đ`} labelFormatter={(l) => `Ngày ${l}`}
              contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Target" fill="#cdddff" radius={[2, 2, 0, 0]} />
            <Bar dataKey="Đã đạt" fill="#5266eb" radius={[2, 2, 0, 0]} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Bảng overview 12 tháng + cảnh báo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 glass-panel overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 bg-white/5">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Tiến độ cả năm 2026</h3>
            <p className="text-[11px] text-[#c3c3cc] mt-0.5">
              Tổng target năm: <b>{moneyShort(data.yearlyTarget.total)}</b>
            </p>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-[12px]">
            <thead className="bg-[#272735] text-[#ededf3]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tháng</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Mục tiêu</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Đã đạt</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">% Đạt</th>
                <th className="text-center px-3 py-2 font-semibold whitespace-nowrap">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {data.allMonths.map((m) => {
                const s = STATUS_META[m.status];
                const isCurrent = m.month === data.currentMonth?.month;
                return (
                  <tr key={m.month}
                      onClick={() => setActiveMonth(m.month)}
                      className={cn(
                        'border-t border-white/10 cursor-pointer hover:bg-[#272735] transition-colors',
                        isCurrent && 'bg-amber-500/10',
                        m.month === shownMonth.month && 'bg-[#272735]',
                      )}>
                    <td className="px-3 py-2.5 font-semibold text-[#ededf3] whitespace-nowrap">
                      T{m.month}{isCurrent && <span className="ml-1.5 text-[10px] text-amber-400">(hiện tại)</span>}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#c3c3cc] whitespace-nowrap">{moneyShort(m.targetRev)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#c3c3cc] whitespace-nowrap">{moneyShort(m.actualRev)}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-bold text-[#ededf3] whitespace-nowrap">{m.pctTarget}%</td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border', s.cls)}>
                        <span className={cn('w-1.5 h-1.5 rounded-full', s.dot)} />{s.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>

        <div className="glass-panel overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-white/10 bg-white/5 flex items-center gap-2">
            <AlertTriangle strokeWidth={1.75} className="w-3.5 h-3.5 text-amber-400" />
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Cảnh báo</h3>
            <span className="ml-auto text-[11px] text-[#c3c3cc]">{data.warnings.length}</span>
          </div>
          <div className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-2 max-h-[400px]">
            {data.warnings.length === 0 ? (
              <p className="text-[12px] text-[#c3c3cc] text-center py-6">Không có cảnh báo.</p>
            ) : (
              data.warnings.map((w, i) => (
                <div key={i} className="text-[11px] bg-amber-500/15 border border-amber-500/30 text-amber-400 rounded px-2.5 py-1.5 leading-snug">
                  {w}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, sub, badge }: {
  icon: React.ReactNode; label: string; value: string; sub?: string; badge?: React.ReactNode;
}) {
  return (
    <div className="glass-panel p-4">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          {icon}
          <span className="text-[11px] font-semibold text-[#c3c3cc] uppercase tracking-wide">{label}</span>
        </div>
        {badge}
      </div>
      <p className="text-xl font-bold font-display text-[#ededf3] leading-tight">{value}</p>
      {sub && <p className="text-[11px] text-[#c3c3cc] mt-1 font-medium">{sub}</p>}
    </div>
  );
}
