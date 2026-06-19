'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp, ShoppingBag, CalendarDays, Award, RefreshCw, FileSpreadsheet, AlertTriangle, Inbox,
} from '@/components/ui/icons';
import { getFacebookDashboard, FacebookDashboardData, FacebookMonthSummary } from '@/lib/api';
import { cn } from '@/lib/utils';
import ChannelDashboardSkeleton from './ChannelDashboardSkeleton';

let _fbCache: { data: FacebookDashboardData; ts: number } | null = null;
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

export default function FacebookDashboard({ onViewRaw }: Props) {
  const [data, setData]       = useState<FacebookDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [activeMonth, setActiveMonth] = useState<number | null>(null);

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getFacebookDashboard();
    if (res?.success && res.data) {
      setError(null);
      _fbCache = { data: res.data, ts: Date.now() };
      setData(res.data);
      if (activeMonth == null) setActiveMonth(res.data.current?.month ?? null);
    } else if (!quiet) { setError('Không tải được dashboard.'); }
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    if (_fbCache && Date.now() - _fbCache.ts < CACHE_TTL) {
      setData(_fbCache.data);
      setActiveMonth(_fbCache.data.current?.month ?? null);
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

  const shown: FacebookMonthSummary | null = useMemo(() => {
    if (!data) return null;
    return data.allMonths.find((m) => m.month === activeMonth) || data.current;
  }, [data, activeMonth]);

  if (loading) return <ChannelDashboardSkeleton />;
  if (error || !data) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <AlertTriangle strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Không tải được dashboard</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">{error || 'Chưa có dữ liệu.'}</p>
      <button onClick={() => fetchData()} className="mt-4 text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5">
        <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
      </button>
    </div>
  );
  if (!shown) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <Inbox strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Chưa có dữ liệu</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">Chưa có data Facebook tháng nào.</p>
    </div>
  );

  const totalQty = shown.topProducts.reduce((s, p) => s + p.qty, 0);
  const totalTopRev = shown.topProducts.reduce((s, p) => s + p.revenue, 0);
  const topRevPct = shown.totalRevenue > 0 ? Math.round((totalTopRev / shown.totalRevenue) * 1000) / 10 : 0;

  const chartData = shown.daily.map((d) => ({ day: d.day, 'Doanh thu': d.revenue }));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarDays strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />
          <span className="text-[12px] text-[#c3c3cc] font-semibold">Tháng:</span>
          <div className="flex flex-wrap gap-1">
            {data.allMonths.map((m) => (
              <button key={m.month}
                onClick={() => setActiveMonth(m.month)}
                className={cn(
                  'text-[12px] px-2.5 py-1 rounded-md border transition-colors font-medium',
                  m.month === shown.month
                    ? 'bg-[#5266eb] text-white border-[#5266eb] hover:brightness-110'
                    : 'bg-transparent text-[#c3c3cc] border-white/15 hover:bg-[#272735]',
                )}>
                T{m.month}
                {m.month === data.current?.month && (
                  <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-amber-400" title="Tháng hiện tại" />
                )}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => fetchData()} className="text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
            <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
          </button>
          {onViewRaw && (
            <button onClick={onViewRaw} className="text-[12px] font-medium text-[#ededf3] hover:text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
              <FileSpreadsheet strokeWidth={1.75} className="w-3.5 h-3.5" /> Xem file gốc
            </button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger-in">
        <KpiCard icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />}
                 label="Doanh thu tháng" value={moneyShort(shown.totalRevenue)}
                 sub={`${numVN(shown.totalRevenue)} đ`} />
        <KpiCard icon={<CalendarDays strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />}
                 label="Số ngày có data" value={`${shown.daysWithData}`}
                 sub={`Avg ${moneyShort(shown.avgPerDay)}/ngày`} />
        <KpiCard icon={<ShoppingBag strokeWidth={1.75} className="w-4 h-4 text-sky-400" />}
                 label="SL bán (Top 10 SP)" value={numVN(totalQty)}
                 sub={`AOV ${moneyShort(totalTopRev / Math.max(totalQty, 1))}`} />
        <KpiCard icon={<Award strokeWidth={1.75} className="w-4 h-4 text-amber-400" />}
                 label="Top 10 đóng góp" value={`${topRevPct}%`}
                 sub={`${moneyShort(totalTopRev)} / ${moneyShort(shown.totalRevenue)}`} />
      </div>

      {/* Daily chart */}
      <div className="glass-panel rounded-md p-4">
        <h3 className="text-sm font-bold font-display text-[#ededf3] mb-3">Doanh thu theo ngày · {shown.monthLabel}</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
            <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#70707d' }} interval={0} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} />
            <YAxis tick={{ fontSize: 11, fill: '#70707d' }} tickFormatter={(v) => moneyShort(v as number)} width={70} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} />
            <Tooltip
              formatter={(v: number) => `${numVN(v)} đ`}
              labelFormatter={(l) => `Ngày ${l}`}
              contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Doanh thu" fill="#5266eb" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Top SP + so sánh tháng */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 glass-panel rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#272735]">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Top 10 sản phẩm · {shown.monthLabel} — kèm tồn kho</h3>
            <p className="text-[11px] text-[#c3c3cc] mt-0.5">Tồn = gộp mọi size/màu của mã gốc (Q-ERP) · <span className="text-rose-400 font-semibold">đỏ</span> = bán mạnh nhưng sắp hết (≤20 ngày)</p>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-[12px]">
              <thead className="bg-[#272735] text-[#ededf3]">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">#</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Mã SP</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tên</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">SL bán</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Doanh thu</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Tồn còn</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Còn (ngày)</th>
                </tr>
              </thead>
              <tbody>
                {shown.topProducts.map((p, i) => (
                  <tr key={`${p.sku}-${i}`} className="border-t border-white/10 hover:bg-[#272735]">
                    <td className="px-3 py-1.5 font-bold text-[#c3c3cc] whitespace-nowrap">{i + 1}</td>
                    <td className="px-3 py-1.5 font-mono text-[#ededf3] font-semibold whitespace-nowrap">{p.sku}</td>
                    <td className="px-3 py-1.5 text-[#ededf3] truncate max-w-[260px]" title={p.name}>{p.name}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{numVN(p.qty)}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums font-bold text-emerald-400 whitespace-nowrap">{moneyShort(p.revenue)}</td>
                    <td className={cn('px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap', p.stockTag === 'low' ? 'text-rose-400 font-bold' : 'text-[#ededf3]')}>
                      {p.stockTag === 'none' || p.stockAvailable == null
                        ? <span className="text-[#70707d]">—</span>
                        : <>{numVN(p.stockAvailable)}{p.variantCount ? <span className="text-[#70707d] font-normal"> ·{p.variantCount}</span> : null}</>}
                    </td>
                    <td className={cn('px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap', p.stockTag === 'low' ? 'text-rose-400 font-bold' : 'text-[#c3c3cc]')}>
                      {p.stockTag === 'none' || p.daysLeft == null
                        ? <span className="text-[#70707d]">—</span>
                        : (p.daysLeft >= 999 ? '∞' : numVN(p.daysLeft))}
                    </td>
                  </tr>
                ))}
                {shown.topProducts.length === 0 && (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-[#c3c3cc]">Chưa có data SP cho tháng này.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-2 glass-panel rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#272735]">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">So sánh tháng</h3>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-[12px]">
              <thead className="bg-[#272735] text-[#ededf3]">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tháng</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Doanh thu</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Avg/ngày</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Ngày</th>
                </tr>
              </thead>
              <tbody>
                {data.allMonths.map((m) => (
                  <tr key={m.month} onClick={() => setActiveMonth(m.month)}
                      className={cn('border-t border-white/10 cursor-pointer hover:bg-[#272735] transition-colors',
                                    m.month === shown.month && 'bg-[#272735]')}>
                    <td className="px-3 py-1.5 font-semibold text-[#ededf3] whitespace-nowrap">T{m.month}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{moneyShort(m.totalRevenue)}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{moneyShort(m.avgPerDay)}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.daysWithData}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, sub }: {
  icon: React.ReactNode; label: string; value: string; sub?: string;
}) {
  return (
    <div className="glass-panel rounded-md p-4">
      <div className="flex items-center gap-1.5 mb-2">
        {icon}
        <span className="text-[11px] font-semibold text-[#c3c3cc] uppercase tracking-wide">{label}</span>
      </div>
      <p className="text-xl font-bold font-display text-[#ededf3] leading-tight">{value}</p>
      {sub && <p className="text-[11px] text-[#c3c3cc] mt-1 font-medium">{sub}</p>}
    </div>
  );
}
