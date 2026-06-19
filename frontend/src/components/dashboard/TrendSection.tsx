'use client';

import { useState, useEffect } from 'react';
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { RefreshCw } from '@/components/ui/icons';
import { getInventoryTrend, InventoryTrendPoint } from '@/lib/api';

/** Xu hướng KHO theo ngày (bổ sung cho "Doanh thu theo ngày") — dùng chung style recharts với dashboard. */

const NAVY = '#5266eb';    // mercury blue — series chính
const AMBER = '#d8b878';   // brand gold (dark) — vốn đọng
const ROSE = '#fb7185';    // rose-400 — SKU sắp hết
const STEEL = '#cdddff';   // ghost blue — bán chậm
const GRID = 'rgba(255,255,255,0.08)';
const AXIS = '#70707d';

const TOOLTIP = {
  background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8,
  color: '#ededf3', fontSize: 12, boxShadow: '0 10px 30px rgba(0,0,0,.35)',
} as const;

const shortVnd = (n: number) =>
  !n ? '0' : n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, '') + ' tỷ'
    : n >= 1e6 ? Math.round(n / 1e6) + ' tr' : Math.round(n).toLocaleString('vi-VN');
const ddmm = (iso: string) => { const p = iso.split('-'); return `${p[2]}/${p[1]}`; };

export default function TrendSection() {
  const [pts, setPts] = useState<InventoryTrendPoint[] | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    getInventoryTrend(30)
      .then((res) => { setPts(res?.success ? (res.data ?? []) : []); })
      .catch(() => setPts([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const data = (pts ?? []).map((p) => ({
    name: ddmm(p.date),
    'Giá trị tồn': p.stockValue,
    'Vốn đọng': p.deadStockValue,
    'Sắp hết': p.lowStockCount,
    'Bán chậm': p.slowCount,
  }));
  const enough = data.length >= 2;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <ChartCard title="Giá trị tồn & vốn đọng" sub="30 ngày gần nhất · VND" onRefresh={load}>
        {loading ? <Loading /> : !enough ? <Empty /> : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gStockValue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={NAVY} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={NAVY} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
              <XAxis dataKey="name" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} minTickGap={20} />
              <YAxis stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} width={42}
                tickFormatter={(v) => shortVnd(v)} />
              <Tooltip contentStyle={TOOLTIP} formatter={(v: number) => shortVnd(v) + ' đ'} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Area type="monotone" dataKey="Giá trị tồn" stroke={NAVY} strokeWidth={2} fill="url(#gStockValue)" />
              <Area type="monotone" dataKey="Vốn đọng" stroke={AMBER} strokeWidth={1.75} fill="none" />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <ChartCard title="SKU sắp hết & bán chậm" sub="30 ngày gần nhất · số mã" onRefresh={load}>
        {loading ? <Loading /> : !enough ? <Empty /> : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
              <XAxis dataKey="name" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} minTickGap={20} />
              <YAxis stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} width={30} allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP} formatter={(v: number) => `${v} mã`} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="Sắp hết" stroke={ROSE} strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="Bán chậm" stroke={STEEL} strokeWidth={1.75} strokeDasharray="4 3" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
    </div>
  );
}

function ChartCard({ title, sub, onRefresh, children }: {
  title: string; sub: string; onRefresh: () => void; children: React.ReactNode;
}) {
  return (
    <div className="glass-panel p-5">
      <div className="flex justify-between items-start mb-4">
        <div>
          <h3 className="font-semibold text-[#ededf3] text-sm font-bold">{title}</h3>
          <p className="text-[12px] text-[#c3c3cc] mt-0.5">{sub}</p>
        </div>
        <button onClick={onRefresh} className="text-[#70707d] hover:text-[#ededf3] transition-colors" title="Tải lại">
          <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="h-56 w-full">{children}</div>
    </div>
  );
}

const Loading = () => (
  <div className="h-full flex items-center justify-center text-[#c3c3cc] text-xs animate-pulse">Đang tải dữ liệu...</div>
);
const Empty = () => (
  <div className="h-full flex items-center justify-center text-center text-[#c3c3cc] text-xs px-4">
    Chưa đủ lịch sử để vẽ xu hướng (cần ≥ 2 ngày quét).<br />Biểu đồ sẽ tự đầy dần khi máy chạy mỗi ngày.
  </div>
);
