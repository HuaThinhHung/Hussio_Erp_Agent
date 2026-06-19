'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart, Line,
  PieChart, Pie, Cell,
} from 'recharts';
import {
  Target, TrendingUp, Percent, Wallet, CalendarDays, RefreshCw, FileSpreadsheet, Music2, AlertTriangle, Inbox,
} from '@/components/ui/icons';
import { getTikTokDashboard, TikTokDashboardData, TikTokMonthSummary } from '@/lib/api';
import { cn } from '@/lib/utils';
import ChannelDashboardSkeleton from './ChannelDashboardSkeleton';

let _tiktokCache: { data: TikTokDashboardData; ts: number } | null = null;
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

const STATUS_META: Record<'exceed' | 'met' | 'miss', { label: string; cls: string }> = {
  exceed: { label: 'Vượt',      cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  met:    { label: 'Đạt',       cls: 'bg-sky-500/15 text-sky-400 border-sky-500/30' },
  miss:   { label: 'Không đạt', cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
};

const SOURCE_COLORS = { affiliate: '#5266eb', vsa: '#cdddff', ttms: '#d8b878', livestream: '#c3c3cc' };
const SOURCE_LABELS = { affiliate: 'AFFILIATE', vsa: 'VSA-INHOUSE', ttms: 'TTMS', livestream: 'LIVESTREAM' };

export default function TikTokDashboard({ onViewRaw }: Props) {
  const [data, setData]       = useState<TikTokDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [activeMonth, setActiveMonth] = useState<number | null>(null);

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getTikTokDashboard();
    if (res?.success && res.data) {
      setError(null);
      _tiktokCache = { data: res.data, ts: Date.now() };
      setData(res.data);
      if (activeMonth == null) setActiveMonth(res.data.current?.month ?? null);
    } else if (!quiet) { setError('Không tải được dashboard.'); }
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    if (_tiktokCache && Date.now() - _tiktokCache.ts < CACHE_TTL) {
      setData(_tiktokCache.data);
      setActiveMonth(_tiktokCache.data.current?.month ?? null);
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

  const shown: TikTokMonthSummary | null = useMemo(() => {
    if (!data) return null;
    return data.allMonths.find((m) => m.month === activeMonth) || data.current;
  }, [data, activeMonth]);

  if (loading) return <ChannelDashboardSkeleton />;
  if (error) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <AlertTriangle strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Không tải được dashboard</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">{error}</p>
      <button onClick={() => fetchData()} className="mt-4 text-[12px] font-medium text-[#ededf3] hover:bg-[#272735] border border-white/15 hover:border-white/15 px-3 py-1.5 rounded-md transition-colors inline-flex items-center gap-1.5">
        <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
      </button>
    </div>
  );
  if (!data || !shown) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <Inbox strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Chưa có dữ liệu</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">Chưa có số liệu TikTok để hiển thị.</p>
    </div>
  );

  const meta = shown.status ? STATUS_META[shown.status] : null;

  // Build chart data: merge target + actual daily
  const daysInMonth = new Date(2026, shown.month, 0).getDate();
  const chartData = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const t = shown.targetDaily?.find((d) => d.day === day);
    const a = shown.actualDaily?.find((d) => d.day === day);
    return {
      day,
      'Target NMV': t?.total ?? 0,
      'Actual NMV': a?.nmv ?? 0,
      'GMV':        a?.gmv ?? 0,
    };
  });

  const pieData = shown.targetByChannel
    ? [
        { name: SOURCE_LABELS.affiliate,  value: shown.targetByChannel.affiliate,  color: SOURCE_COLORS.affiliate },
        { name: SOURCE_LABELS.vsa,        value: shown.targetByChannel.vsa,        color: SOURCE_COLORS.vsa },
        { name: SOURCE_LABELS.ttms,       value: shown.targetByChannel.ttms,       color: SOURCE_COLORS.ttms },
        { name: SOURCE_LABELS.livestream, value: shown.targetByChannel.livestream, color: SOURCE_COLORS.livestream },
      ]
    : [];

  const marginPct = shown.actualNMV && shown.actualNMV > 0 ? Math.round((shown.profit! / shown.actualNMV) * 1000) / 10 : 0;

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
          <button onClick={() => fetchData()} className="text-[12px] font-medium text-[#ededf3] hover:bg-[#272735] border border-white/15 px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
            <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
          </button>
          {onViewRaw && (
            <button onClick={onViewRaw} className="text-[12px] font-medium text-[#ededf3] hover:bg-[#272735] border border-white/15 px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
              <FileSpreadsheet strokeWidth={1.75} className="w-3.5 h-3.5" /> Xem file gốc
            </button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger-in">
        <KpiCard icon={<Target strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />}
                 label="Mục tiêu NMV" value={shown.targetTotal ? moneyShort(shown.targetTotal) : '—'}
                 sub={shown.targetTotal ? `Tháng ${shown.month}` : 'Chưa có target'} />
        <KpiCard icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />}
                 label="Đã đạt NMV" value={shown.actualNMV ? moneyShort(shown.actualNMV) : '—'}
                 sub={shown.actualNMV ? `GMV ${moneyShort(shown.actualGMV!)} · Hoàn ${moneyShort(shown.actualRefund!)}` : 'Chưa có actual'} />
        <KpiCard icon={<Percent strokeWidth={1.75} className="w-4 h-4 text-amber-400" />}
                 label="% Đạt" value={shown.pctTarget ? `${shown.pctTarget}%` : '—'}
                 badge={meta && <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded border', meta.cls)}>{meta.label}</span>} />
        <KpiCard icon={<Wallet strokeWidth={1.75} className="w-4 h-4 text-rose-400" />}
                 label="Lãi gộp (NMV − Giá vốn)" value={shown.profit ? moneyShort(shown.profit) : '—'}
                 sub={shown.profit ? `Margin ${marginPct}% · COGS ${moneyShort(shown.actualCOGS!)}` : 'Chưa có actual'} />
      </div>

      {/* Chart + pie */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 glass-panel rounded-md p-4">
          <h3 className="text-sm font-bold font-display text-[#ededf3] mb-1">NMV theo ngày · {shown.monthLabel}</h3>
          <p className="text-[11px] text-[#c3c3cc] mb-3">Xám = Target NMV · Navy = Actual NMV · Đường vàng = GMV</p>
          <ResponsiveContainer width="100%" height={260}>
            <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: -8, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#70707d' }} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} interval={1} />
              <YAxis tick={{ fontSize: 11, fill: '#70707d' }} axisLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickLine={{ stroke: 'rgba(255,255,255,0.12)' }} tickFormatter={(v) => moneyShort(v as number)} width={70} />
              <Tooltip
                formatter={(v: number) => `${numVN(v)} đ`}
                labelFormatter={(l) => `Ngày ${l}`}
                contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Target NMV" fill="#cdddff" radius={[2, 2, 0, 0]} />
              <Bar dataKey="Actual NMV" fill="#5266eb" radius={[2, 2, 0, 0]} />
              <Line type="monotone" dataKey="GMV" stroke="#d8b878" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="glass-panel rounded-md p-4 flex flex-col">
          <h3 className="text-sm font-bold font-display text-[#ededf3] mb-1">Target theo nguồn</h3>
          {pieData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-[#c3c3cc] text-sm py-8">Chưa có target T{shown.month}</div>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} innerRadius={40}>
                    {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                  </Pie>
                  <Tooltip
                    formatter={(v: number) => moneyShort(v)}
                    contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="space-y-1.5">
                {pieData.map((p) => (
                  <div key={p.name} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm" style={{ background: p.color }} />
                      <span className="text-[#c3c3cc] font-medium">{p.name}</span>
                    </div>
                    <span className="font-mono tabular-nums text-[#ededf3] font-semibold">{moneyShort(p.value)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bảng tháng */}
      <div className="glass-panel rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#272735]">
          <h3 className="text-sm font-bold font-display text-[#ededf3]">So sánh các tháng</h3>
        </div>
        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-[12px]">
            <thead className="bg-[#272735] text-[#c3c3cc]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tháng</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Target NMV</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Actual NMV</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">% Đạt</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">GMV</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Hoàn hủy</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Giá vốn</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Lãi gộp</th>
              </tr>
            </thead>
            <tbody>
              {data.allMonths.map((m) => {
                const sMeta = m.status ? STATUS_META[m.status] : null;
                return (
                  <tr key={m.month} onClick={() => setActiveMonth(m.month)}
                      className={cn('border-t border-white/10 cursor-pointer hover:bg-[#272735] transition-colors',
                                    m.month === shown.month && 'bg-[#272735]')}>
                    <td className="px-3 py-1.5 font-semibold text-[#ededf3] whitespace-nowrap">T{m.month}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.targetTotal ? moneyShort(m.targetTotal) : '—'}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.actualNMV ? moneyShort(m.actualNMV) : '—'}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      {m.pctTarget !== undefined ? (
                        <span className={cn('font-bold text-[11px] px-1.5 py-0.5 rounded border', sMeta?.cls)}>{m.pctTarget}%</span>
                      ) : <span className="text-[#70707d]">—</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.actualGMV ? moneyShort(m.actualGMV) : '—'}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums text-rose-400 whitespace-nowrap">{m.actualRefund ? moneyShort(m.actualRefund) : '—'}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.actualCOGS ? moneyShort(m.actualCOGS) : '—'}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums font-bold text-emerald-400 whitespace-nowrap">{m.profit ? moneyShort(m.profit) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, sub, badge }: {
  icon: React.ReactNode; label: string; value: string; sub?: string; badge?: React.ReactNode;
}) {
  return (
    <div className="glass-panel rounded-md p-4">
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
