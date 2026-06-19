'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart,
} from 'recharts';
import {
  Target, TrendingUp, ShoppingBag, Megaphone, CalendarDays, RefreshCw, FileSpreadsheet, Users, MousePointerClick, AlertTriangle,
} from '@/components/ui/icons';
import { getShopeeDashboard, ShopeeDashboardData, ShopeeMonthSummary } from '@/lib/api';
import { cn } from '@/lib/utils';
import ChannelDashboardSkeleton from './ChannelDashboardSkeleton';

let _shopeeCache: { data: ShopeeDashboardData; ts: number } | null = null;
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

export default function ShopeeDashboard({ onViewRaw }: Props) {
  const [data, setData]       = useState<ShopeeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const [activeGid, setActiveGid] = useState<string | null>(null);

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getShopeeDashboard();
    if (res?.success && res.data) {
      _shopeeCache = { data: res.data, ts: Date.now() };
      setData(res.data);
      setError(null);
      if (!activeGid) setActiveGid(res.data.current?.gid ?? null);
    } else if (!quiet) {
      setError('Không tải được dashboard.');
    }
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    if (_shopeeCache && Date.now() - _shopeeCache.ts < CACHE_TTL) {
      setData(_shopeeCache.data);
      setActiveGid(_shopeeCache.data.current?.gid ?? null);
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

  const shown: ShopeeMonthSummary | null = useMemo(() => {
    if (!data) return null;
    return data.allMonths.find((m) => m.gid === activeGid) || data.current;
  }, [data, activeGid]);

  if (loading) return <ChannelDashboardSkeleton />;
  if (error) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <AlertTriangle strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Không tải được dashboard</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">{error}</p>
      <button onClick={() => fetchData()}
        className="mt-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#ededf3] border border-white/15 hover:bg-[#272735] px-3 py-1.5 rounded-md transition-colors">
        <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
      </button>
    </div>
  );
  if (!data || !shown) return (
    <div className="bg-[#1e1e2a] border border-white/10 rounded-md p-8 text-center">
      <FileSpreadsheet strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
      <h3 className="text-sm font-bold font-display text-[#ededf3]">Chưa có dữ liệu</h3>
      <p className="text-[12px] text-[#c3c3cc] mt-1">Chưa có số liệu kênh Shopee cho kỳ này.</p>
    </div>
  );

  const meta = STATUS_META[shown.status];
  const adsPct  = shown.actualGMV > 0 ? Math.round((shown.totalAdsGMV / shown.actualGMV) * 1000) / 10 : 0;
  const ordersPerDay = shown.daysWithData > 0 ? Math.round(shown.totalOrders / shown.daysWithData) : 0;

  const chartData = shown.daily.map((d) => ({
    day:  d.day,
    Target: d.targetGMV,
    'Đã đạt': d.actualGMV,
    Ads: d.adsGMV,
  }));

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[#1e1e2a] border border-white/10 rounded-md px-4 py-3 flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <CalendarDays strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />
          <span className="text-[12px] text-[#c3c3cc] font-semibold">Tháng:</span>
          <div className="flex gap-1 flex-wrap">
            {data.allMonths.map((m) => (
              <button key={m.gid}
                onClick={() => setActiveGid(m.gid)}
                className={cn(
                  'text-[12px] px-2.5 py-1 rounded-md border transition-colors font-medium',
                  m.gid === shown.gid
                    ? 'bg-[#5266eb] text-white border-[#5266eb] hover:brightness-110'
                    : 'bg-transparent text-[#c3c3cc] border-white/15 hover:bg-[#272735]',
                )}>
                {m.tabName.trim()}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => fetchData()}
            className="text-[12px] font-medium text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
            <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
          </button>
          {onViewRaw && (
            <button onClick={onViewRaw}
              className="text-[12px] font-medium text-[#ededf3] border border-white/15 hover:bg-[#272735] px-2.5 py-1.5 rounded-md transition-colors flex items-center gap-1.5">
              <FileSpreadsheet strokeWidth={1.75} className="w-3.5 h-3.5" /> Xem file gốc
            </button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger-in">
        <KpiCard icon={<Target strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />}
                 label="GMV mục tiêu" value={moneyShort(shown.targetGMV)}
                 sub={`Thực: ${moneyShort(shown.actualGMV)} (${shown.pctTarget}%)`}
                 badge={<span className={cn('text-[11px] font-bold px-2 py-0.5 rounded border', meta.cls)}>{meta.label}</span>} />
        <KpiCard icon={<ShoppingBag strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />}
                 label="Số đơn" value={numVN(shown.totalOrders)}
                 sub={`${ordersPerDay} đơn/ngày · AOV ${moneyShort(shown.avgAOV)}`} />
        <KpiCard icon={<Users strokeWidth={1.75} className="w-4 h-4 text-sky-400" />}
                 label="Traffic" value={`${numVN(shown.avgTraffic)}/ngày`}
                 sub={`CR ${shown.avgCRPct}% · CTR ${shown.avgCTRPct}%`} />
        <KpiCard icon={<Megaphone strokeWidth={1.75} className="w-4 h-4 text-amber-400" />}
                 label="Chi phí Ads" value={moneyShort(shown.totalAdsGMV)}
                 sub={<>{adsPct}% GMV{adsPct > 30 && <span className="text-amber-400"> · cao</span>}</>} />
      </div>

      {/* Daily chart */}
      <div className="glass-panel p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold font-display text-[#ededf3]">GMV theo ngày · {shown.tabName.trim()}</h3>
            <p className="text-[11px] text-[#c3c3cc] mt-0.5">Xám = Target · Navy = Thực đạt · Vàng = Chi phí Ads</p>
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
            <Bar dataKey="Target" fill="#c3c3cc" radius={[2, 2, 0, 0]} />
            <Bar dataKey="Đã đạt" fill="#5266eb" radius={[2, 2, 0, 0]} />
            <Bar dataKey="Ads" fill="#d8b878" radius={[2, 2, 0, 0]} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Funnel + bảng tháng */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 glass-panel overflow-hidden">
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#272735]">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">So sánh tháng</h3>
          </div>
          <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full text-[12px]">
            <thead className="bg-[#272735] text-[#c3c3cc]">
              <tr>
                <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Tháng</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">GMV</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">% Đạt</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Đơn</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">AOV</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">CR</th>
                <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Ads</th>
              </tr>
            </thead>
            <tbody>
              {data.allMonths.map((m) => {
                const s = STATUS_META[m.status];
                const adsP = m.actualGMV > 0 ? Math.round((m.totalAdsGMV / m.actualGMV) * 1000) / 10 : 0;
                return (
                  <tr key={m.gid} onClick={() => setActiveGid(m.gid)}
                      className={cn('border-t border-white/10 cursor-pointer hover:bg-[#272735] transition-colors',
                                    m.gid === shown.gid && 'bg-[#272735]')}>
                    <td className="px-3 py-1.5 font-semibold text-[#ededf3] whitespace-nowrap">{m.tabName.trim()}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{moneyShort(m.actualGMV)}</td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <span className={cn('font-bold', s.cls.includes('emerald') && 'text-emerald-400',
                                          s.cls.includes('rose') && 'text-rose-400',
                                          s.cls.includes('sky') && 'text-sky-400')}>{m.pctTarget}%</span>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{numVN(m.totalOrders)}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{moneyShort(m.avgAOV)}</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">{m.avgCRPct}%</td>
                    <td className="px-3 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {moneyShort(m.totalAdsGMV)} <span className="text-[#70707d]">({adsP}%)</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>

        <div className="lg:col-span-2 glass-panel p-4">
          <div className="flex items-center gap-2 mb-3">
            <MousePointerClick strokeWidth={1.75} className="w-3.5 h-3.5 text-[#c3c3cc]" />
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Phễu Marketing — {shown.tabName.trim()}</h3>
          </div>
          <FunnelStep label="Traffic"  value={`${numVN(shown.avgTraffic)} lượt/ngày`} sub={`Tổng ${numVN(shown.avgTraffic * shown.daysWithData)}`}  pct={100} />
          <FunnelStep label="CTR"      value={`${shown.avgCTRPct}%`}                   sub="Click-through rate"                                                pct={shown.avgCTRPct} />
          <FunnelStep label="CR (đơn)" value={`${shown.avgCRPct}%`}                    sub="Conversion rate"                                                    pct={shown.avgCRPct * 30} />
          <FunnelStep label="Đơn"      value={numVN(shown.totalOrders)}                sub={`${ordersPerDay}/ngày · AOV ${moneyShort(shown.avgAOV)}`}            pct={100} accent />
          <FunnelStep label="GMV"      value={moneyShort(shown.actualGMV)}             sub={`${shown.pctTarget}% / mục tiêu ${moneyShort(shown.targetGMV)}`}     pct={Math.min(shown.pctTarget, 100)} accent />
        </div>
      </div>
    </div>
  );
}

function KpiCard({ icon, label, value, sub, badge }: {
  icon: React.ReactNode; label: string; value: string; sub?: React.ReactNode; badge?: React.ReactNode;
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

function FunnelStep({ label, value, sub, pct, accent }: { label: string; value: string; sub?: string; pct: number; accent?: boolean }) {
  return (
    <div className="mb-2 last:mb-0">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#c3c3cc] font-semibold">{label}</span>
        <span className={cn('font-bold', accent ? 'text-[#ededf3]' : 'text-[#c3c3cc]')}>{value}</span>
      </div>
      <div className="h-1.5 bg-[#272735] rounded mt-1 overflow-hidden">
        <div className={cn('h-full transition-all', accent ? 'bg-[#5266eb]' : 'bg-[#cdddff]')}
             style={{ width: `${Math.min(Math.max(pct, 0), 100)}%` }} />
      </div>
      {sub && <p className="text-[10px] text-[#c3c3cc] mt-0.5">{sub}</p>}
    </div>
  );
}
