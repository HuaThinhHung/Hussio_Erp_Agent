'use client';

import { useState, useEffect } from 'react';
import {
  RefreshCw, RotateCw, Sparkles, Flame, Sprout, Snowflake, AlertTriangle,
  Boxes, Wallet, PackageX, TrendingUp, DollarSign, Percent, BarChart3, AlertCircle,
} from '@/components/ui/icons';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ResponsiveContainer,
} from 'recharts';
import {
  getInventoryAnalysis, scrapeInventoryNow, getProfitLoss, getInventoryTrend,
  InventoryAnalysis, AnalysisItem, StockTag, ProfitLoss, InventoryTrendPoint,
} from '@/lib/api';
import QerpConnect from './QerpConnect';
import { cn } from '@/lib/utils';

interface AnalysisTabProps {
  onAskAI: (prompt: string) => void;
}

// 4.39 tỷ · 226 tr · 55.417
function vndShort(n: number): string {
  if (!n) return '0';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return n.toLocaleString('vi-VN');
}
const numVN = (n: number) => (n ?? 0).toLocaleString('vi-VN');
// 999 = không bán → hiển thị gạch ngang
const fmtDays = (d: number) => (!d || d >= 999 ? '—' : `${numVN(Math.round(d))} ngày`);

const TAG_META: Record<StockTag, { label: string; cls: string; dot: string }> = {
  hot:    { label: 'Bán chạy', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  new:    { label: 'Hàng mới', cls: 'bg-sky-50 text-sky-700 border-sky-200',             dot: 'bg-sky-500' },
  slow:   { label: 'Bán chậm', cls: 'bg-rose-50 text-rose-700 border-rose-200',          dot: 'bg-rose-500' },
  low:    { label: 'Sắp hết',  cls: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-500' },
  normal: { label: 'Bình thường', cls: 'bg-navy-50 text-navy-600 border-line',           dot: 'bg-navy-300' },
};

export default function AnalysisTab({ onAskAI }: AnalysisTabProps) {
  const [data, setData]       = useState<InventoryAnalysis | null>(null);
  const [plData, setPlData]   = useState<ProfitLoss | null>(null);
  const [trend, setTrend]     = useState<InventoryTrendPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [toast, setToast]     = useState('');

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const [res, plRes, trendRes] = await Promise.all([
      getInventoryAnalysis(),
      getProfitLoss(),
      getInventoryTrend(),
    ]);
    if (res?.success) setData(res.data);
    if (plRes?.success) setPlData(plRes.data);
    if (trendRes?.success) setTrend(trendRes.data);
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    fetchData();
    const iv = setInterval(() => fetchData(true), 5 * 60 * 1000);
    const onFocus = () => fetchData(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, []);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 6000); };

  const handleScrape = async () => {
    setScraping(true);
    flash('Đang mở Q-ERP để quét tồn kho (cửa sổ Chrome sẽ hiện ra)...');
    try {
      const res = await scrapeInventoryNow();
      if (res.success) { flash('Đã quét xong tồn kho Q-ERP.'); await fetchData(true); }
      else flash(`Quét lỗi: ${res.error || 'kiểm tra đăng nhập Q-ERP (npm run qerp:login).'}`);
    } catch {
      flash('Không quét được. Cần đăng nhập Q-ERP 1 lần: npm run qerp:login.');
    } finally { setScraping(false); }
  };

  const askRestock = () => {
    if (!data) return;
    onAskAI(
      `Dựa trên tồn kho Q-ERP kho ${data.warehouseCode}: tổng ${numVN(data.totalSkus)} SKU, ` +
      `giá trị tồn ${vndShort(data.totalStockValue)}đ, vốn đọng ${vndShort(data.deadStockValue)}đ ` +
      `(${data.deadStockPct}% — ${data.slowCount} mã bán chậm), ${data.lowStockCount} mã sắp hết, ` +
      `${data.hotCount} mã bán chạy. Hãy tư vấn: (1) nên nhập thêm những mã nào, (2) nên xả/giảm giá mã nào để giải phóng vốn đọng, ` +
      `(3) cách cải thiện doanh thu tháng tới từ cơ cấu hàng này.`
    );
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <QerpConnect onScraped={() => fetchData(true)} />
        <div className="skeleton h-32 rounded-xl" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
        <div className="skeleton h-72 rounded-xl" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-5">
        <QerpConnect onScraped={() => fetchData(true)} />
        <div className="glass-panel p-10 text-center max-w-xl mx-auto">
          <Boxes strokeWidth={1.5} className="w-10 h-10 text-navy-300 mx-auto mb-3" />
          <h3 className="text-base font-bold text-navy-800 font-display">Chưa có dữ liệu tồn kho</h3>
          <p className="text-sm text-navy-600 mt-1.5 leading-relaxed">
            Hệ thống chưa quét được tồn kho từ Q-ERP. Dùng thanh phía trên: bấm <strong>“Đăng nhập Q-ERP”</strong> (đăng nhập 1 lần trên máy chủ), rồi bấm <strong>“Quét ngay”</strong>.
          </p>
        </div>
      </div>
    );
  }

  const dist: Array<{ tag: StockTag; count: number }> = [
    { tag: 'hot', count: data.hotCount },
    { tag: 'new', count: data.newCount },
    { tag: 'normal', count: data.normalCount },
    { tag: 'low', count: data.lowStockCount },
    { tag: 'slow', count: data.slowCount },
  ];
  const distTotal = dist.reduce((s, d) => s + d.count, 0) || 1;

  return (
    <div className="space-y-5">
      {/* ── Thanh kết nối Q-ERP (đăng nhập / quét — không cần terminal) ── */}
      <QerpConnect onScraped={() => fetchData(true)} />

      {/* ── Hero ──────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-xl bg-navy-800 p-6 shadow-navy">
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <span className="text-[12px] text-powder font-semibold">Phân tích hàng hoá · kho {data.warehouseCode}</span>
            <h1 className="text-2xl font-bold font-display text-white mt-1 tracking-tightish">
              {numVN(data.totalSkus)} mã hàng · {numVN(data.totalAvailable)} cái khả dụng
            </h1>
            <p className="text-sm text-navy-200 mt-1 leading-relaxed max-w-lg">
              Toàn bộ tồn kho Q-ERP được phân loại tự động: bán chạy, hàng mới, bán chậm (vốn đọng) và sắp hết — làm nền cho gợi ý nhập hàng.
            </p>
            <div className="flex items-center gap-1.5 mt-2 text-[12px] text-powder font-medium">
              <TrendingUp strokeWidth={1.75} className="w-3.5 h-3.5" />
              Cập nhật {new Date(data.scrapedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={handleScrape} disabled={scraping}
              className={cn('flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-all border border-white/20 text-white hover:bg-white/10', scraping && 'opacity-60 cursor-not-allowed')}>
              <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', scraping && 'animate-spin')} /> {scraping ? 'Đang quét...' : 'Quét lại Q-ERP'}
            </button>
            <button onClick={askRestock}
              className="flex items-center gap-2 bg-white hover:bg-cream text-navy-800 px-4 py-2.5 rounded-md text-xs font-semibold transition-all">
              <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> AI gợi ý nhập hàng
            </button>
          </div>
        </div>
        {toast && <div role="status" aria-live="polite" className="relative z-10 mt-3 text-xs font-medium text-white bg-white/10 border border-white/15 px-3 py-2 rounded-md w-fit">{toast}</div>}
      </div>

      {/* ── KPI ───────────────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 stagger-in">
        <Kpi icon={<Boxes strokeWidth={1.75} className="w-4 h-4" />} label="Tổng giá trị tồn"
          value={vndShort(data.totalStockValue) + ' đ'} sub={`${numVN(data.totalQty)} cái trong kho`} valueClass="text-navy-800" />
        <Kpi icon={<Wallet strokeWidth={1.75} className="w-4 h-4" />} label="Vốn đọng (hàng chậm)"
          value={vndShort(data.deadStockValue) + ' đ'} sub={`${data.deadStockPct}% giá trị tồn · ${numVN(data.slowCount)} mã`}
          valueClass={data.deadStockPct >= 40 ? 'text-rose-600' : 'text-amber-600'} />
        <Kpi icon={<Flame strokeWidth={1.75} className="w-4 h-4" />} label="Hàng bán chạy"
          value={numVN(data.hotCount) + ' mã'} sub={`${numVN(data.newCount)} mã hàng mới`} valueClass="text-emerald-600" />
        <Kpi icon={<AlertTriangle strokeWidth={1.75} className="w-4 h-4" />} label="Cần nhập gấp"
          value={numVN(data.lowStockCount) + ' mã'} sub="Sắp hết · còn nhu cầu bán" valueClass="text-amber-600" />
      </div>

      {/* ── Phân bố cơ cấu hàng ───────────────────────────── */}
      <div className="glass-panel p-5">
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-bold font-display text-navy-800">Cơ cấu hàng hoá theo phân loại</h3>
          <span className="text-[12px] text-navy-600">{numVN(data.totalSkus)} mã</span>
        </div>
        <div className="flex h-3.5 w-full rounded-full overflow-hidden border border-line bg-cream">
          {dist.map((d) => d.count > 0 && (
            <div key={d.tag} className={TAG_META[d.tag].dot} style={{ width: `${(d.count / distTotal) * 100}%` }}
              title={`${TAG_META[d.tag].label}: ${numVN(d.count)} mã`} />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-3">
          {dist.map((d) => (
            <span key={d.tag} className="flex items-center gap-1.5 text-[12px] text-navy-600">
              <span className={cn('w-2 h-2 rounded-full', TAG_META[d.tag].dot)} />
              {TAG_META[d.tag].label} <strong className="text-navy-800">{numVN(d.count)}</strong>
              <span className="text-navy-400">({Math.round((d.count / distTotal) * 100)}%)</span>
            </span>
          ))}
        </div>
      </div>

      {/* ── Xu hướng tồn kho theo thời gian ───────────────── */}
      <InventoryTrendSection data={trend} />

      {/* ── 4 bảng xếp hạng ───────────────────────────────── */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <SkuPanel
          title="Hàng bán chạy" subtitle="Top theo số bán 30 ngày" icon={<Flame strokeWidth={1.75} className="w-4 h-4 text-emerald-600" />}
          accent="emerald" items={data.bestSellers} mode="hot" />
        <SkuPanel
          title="Cần nhập gấp" subtitle="Sắp hết hàng nhưng vẫn đang bán" icon={<AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-amber-600" />}
          accent="amber" items={data.restock} mode="low" />
        <SkuPanel
          title="Vốn đọng — hàng bán chậm" subtitle="Tồn nhiều, gần như không bán → nên xả" icon={<Snowflake strokeWidth={1.75} className="w-4 h-4 text-rose-600" />}
          accent="rose" items={data.deadStock} mode="slow" />
        <SkuPanel
          title="Hàng mới" subtitle="Mới nhập kho gần đây" icon={<Sprout strokeWidth={1.75} className="w-4 h-4 text-sky-600" />}
          accent="sky" items={data.newArrivals} mode="new" />
      </div>
    </div>
  );
}

function InventoryTrendSection({ data }: { data: InventoryTrendPoint[] }) {
  const fmtAxis = (v: number) => (v >= 1e9 ? `${(v / 1e9).toFixed(1)}t` : v >= 1e6 ? `${Math.round(v / 1e6)}tr` : String(v));
  const chartData = data.map((p) => {
    const [, mo, da] = p.date.split('-');
    return { name: `${da}/${mo}`, 'Giá trị tồn': p.stockValue, 'Vốn đọng': p.deadStockValue, 'SKU sắp hết': p.lowStockCount };
  });

  return (
    <div className="glass-panel p-5">
      <div className="flex justify-between items-center mb-1">
        <h3 className="text-sm font-bold font-display text-navy-800">Xu hướng tồn kho theo thời gian</h3>
        <span className="text-[12px] text-navy-600">{data.length} ngày có dữ liệu</span>
      </div>
      <p className="text-[12px] text-navy-600 mb-3">Giá trị tồn &amp; vốn đọng (cột) · số mã sắp hết (đường) — mỗi lần quét 1 điểm</p>

      {data.length < 2 ? (
        <div className="h-40 flex flex-col items-center justify-center text-center text-navy-500">
          <BarChart3 strokeWidth={1.25} className="w-8 h-8 text-navy-200 mb-2" />
          <p className="text-sm">Cần ít nhất 2 ngày quét để vẽ xu hướng.</p>
          <p className="text-[12px] mt-1">Hệ thống tự lưu 1 điểm mỗi lần quét — vài ngày nữa biểu đồ sẽ hiện.</p>
        </div>
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EDE6D8" vertical={false} />
              <XAxis dataKey="name" stroke="#9fb0c7" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis yAxisId="left" stroke="#9fb0c7" fontSize={11} tickLine={false} axisLine={false} tickFormatter={fmtAxis} width={40} />
              <YAxis yAxisId="right" orientation="right" stroke="#9B4434" fontSize={11} tickLine={false} axisLine={false} width={30} />
              <Tooltip
                contentStyle={{ backgroundColor: '#fff', borderColor: '#E7E0D3', borderRadius: 8, fontSize: 12, boxShadow: '0 4px 14px rgba(27,42,65,0.10)' }}
                formatter={(v: number, name: string) => name === 'SKU sắp hết' ? [`${v} mã`, name] : [`${fmtAxis(v)}đ`, name]} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar yAxisId="left" dataKey="Giá trị tồn" fill="#1B2A41" radius={[3, 3, 0, 0]} />
              <Bar yAxisId="left" dataKey="Vốn đọng" fill="#C9A961" radius={[3, 3, 0, 0]} />
              <Line yAxisId="right" type="monotone" dataKey="SKU sắp hết" stroke="#9B4434" strokeWidth={2} dot={{ r: 3 }} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

type Mode = 'hot' | 'low' | 'slow' | 'new';
const ACCENT: Record<string, string> = {
  emerald: 'border-t-emerald-400', amber: 'border-t-amber-400', rose: 'border-t-rose-400', sky: 'border-t-sky-400',
};

function SkuPanel({ title, subtitle, icon, accent, items, mode }: {
  title: string; subtitle: string; icon: React.ReactNode; accent: string; items: AnalysisItem[]; mode: Mode;
}) {
  return (
    <div className={cn('glass-panel p-5 border-t-2', ACCENT[accent])}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {icon}
          <div>
            <h3 className="text-sm font-bold font-display text-navy-800 leading-tight">{title}</h3>
            <p className="text-[12px] text-navy-600 leading-tight mt-0.5">{subtitle}</p>
          </div>
        </div>
        <span className="text-[12px] font-semibold text-navy-500 bg-cream border border-line px-2 py-0.5 rounded-full">{items.length}</span>
      </div>

      {items.length === 0 ? (
        <div className="py-8 text-center text-sm text-navy-500">Không có mã nào trong nhóm này.</div>
      ) : (
        <>
          <div className="hidden md:block overflow-x-auto max-h-[360px] overflow-y-auto scrollbar-thin -mx-1 px-1">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-white z-10">
                <tr className="border-b border-line text-[11px] text-navy-500">
                  <th className="py-2 pr-2 font-semibold">Mã / Tên</th>
                  {mode === 'hot' && <><Th>Bán 30N</Th><Th>TB/ngày</Th><Th>Tồn</Th><Th>Còn bán</Th></>}
                  {mode === 'low' && <><Th>Tồn</Th><Th>TB/ngày</Th><Th>Còn bán</Th><Th>Đang về</Th></>}
                  {mode === 'slow' && <><Th>Tồn</Th><Th>Vốn đọng</Th><Th>Bán 30N</Th><Th>Tuổi</Th></>}
                  {mode === 'new' && <><Th>Tuổi</Th><Th>Tồn</Th><Th>Bán 30N</Th><Th>TB/ngày</Th></>}
                </tr>
              </thead>
              <tbody className="text-sm">
                {items.map((it, idx) => (
                  <tr key={it.productCode + idx} className="border-b border-line/60 hover:bg-cream/50">
                    <td className="py-2 pr-2 max-w-[220px]">
                      <div className="font-semibold text-navy-800 text-[13px]">{it.productCode}</div>
                      <div className="text-[12px] text-navy-500 truncate" title={it.productName}>{it.productName}</div>
                    </td>
                    {mode === 'hot' && <>
                      <Td strong>{numVN(it.sold30)}</Td><Td>{it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'}</Td>
                      <Td>{numVN(it.availableQty)}</Td><Td>{fmtDays(it.daysLeft)}</Td>
                    </>}
                    {mode === 'low' && <>
                      <Td className={it.availableQty <= 0 ? 'text-rose-600 font-bold' : ''}>{numVN(it.availableQty)}</Td>
                      <Td>{it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'}</Td>
                      <Td className="text-amber-600 font-semibold">{fmtDays(it.daysLeft)}</Td>
                      <Td>{it.onwayQty > 0 ? numVN(it.onwayQty) : '—'}</Td>
                    </>}
                    {mode === 'slow' && <>
                      <Td>{numVN(it.availableQty)}</Td><Td strong className="text-rose-600">{vndShort(it.stockValue)}</Td>
                      <Td>{numVN(it.sold30)}</Td><Td>{it.ageDays ? `${numVN(it.ageDays)}N` : '—'}</Td>
                    </>}
                    {mode === 'new' && <>
                      <Td strong className="text-sky-600">{it.ageDays ? `${numVN(it.ageDays)}N` : '—'}</Td>
                      <Td>{numVN(it.availableQty)}</Td><Td>{numVN(it.sold30)}</Td><Td>{it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'}</Td>
                    </>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Thẻ mobile */}
          <div className="md:hidden space-y-2.5 max-h-[460px] overflow-y-auto scrollbar-thin -mx-1 px-1">
            {items.map((it, idx) => (
              <div key={it.productCode + idx} className="border border-line rounded-lg p-3 bg-white active:bg-cream/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-navy-800 text-[13px] leading-tight">{it.productCode}</div>
                    <div className="text-[12px] text-navy-500 truncate leading-tight mt-0.5" title={it.productName}>{it.productName}</div>
                  </div>
                  <span className={cn('shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border', TAG_META[it.tag].cls)}>
                    <span className={cn('w-1.5 h-1.5 rounded-full', TAG_META[it.tag].dot)} />{TAG_META[it.tag].label}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 mt-2.5">
                  {mode === 'hot' && <>
                    <StatTile label="Bán 30N" value={numVN(it.sold30)} />
                    <StatTile label="TB/ngày" value={it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'} />
                    <StatTile label="Tồn" value={numVN(it.availableQty)} />
                    <StatTile label="Còn bán" value={fmtDays(it.daysLeft)} />
                  </>}
                  {mode === 'low' && <>
                    <StatTile label="Tồn" value={numVN(it.availableQty)} cls={it.availableQty <= 0 ? 'text-rose-600' : undefined} />
                    <StatTile label="TB/ngày" value={it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'} />
                    <StatTile label="Còn bán" value={fmtDays(it.daysLeft)} cls="text-amber-600" />
                    <StatTile label="Đang về" value={it.onwayQty > 0 ? numVN(it.onwayQty) : '—'} />
                  </>}
                  {mode === 'slow' && <>
                    <StatTile label="Tồn" value={numVN(it.availableQty)} />
                    <StatTile label="Vốn đọng" value={vndShort(it.stockValue)} cls="text-rose-600" />
                    <StatTile label="Bán 30N" value={numVN(it.sold30)} />
                    <StatTile label="Tuổi" value={it.ageDays ? `${numVN(it.ageDays)}N` : '—'} />
                  </>}
                  {mode === 'new' && <>
                    <StatTile label="Tuổi" value={it.ageDays ? `${numVN(it.ageDays)}N` : '—'} cls="text-sky-600" />
                    <StatTile label="Tồn" value={numVN(it.availableQty)} />
                    <StatTile label="Bán 30N" value={numVN(it.sold30)} />
                    <StatTile label="TB/ngày" value={it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'} />
                  </>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const StatTile = ({ label, value, cls }: { label: string; value: string; cls?: string }) => (
  <div className="bg-cream/60 rounded-md py-1.5 px-1">
    <div className="text-[10px] text-navy-500 leading-tight">{label}</div>
    <div className={cn('text-[13px] font-bold leading-tight mt-0.5', cls || 'text-navy-700')}>{value}</div>
  </div>
);
const Th = ({ children }: { children: React.ReactNode }) => <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">{children}</th>;
const Td = ({ children, strong, className }: { children: React.ReactNode; strong?: boolean; className?: string }) => (
  <td className={cn('py-2 px-2 text-right whitespace-nowrap', strong ? 'font-semibold text-navy-800' : 'text-navy-600', className)}>{children}</td>
);

function Kpi({ icon, label, value, sub, valueClass }: {
  icon: React.ReactNode; label: string; value: string; sub: string; valueClass: string;
}) {
  return (
    <div className="glass-panel p-5">
      <div className="flex justify-between items-start">
        <span className="text-[12px] font-semibold text-navy-600 leading-tight">{label}</span>
        <span className="bg-navy-50 w-8 h-8 rounded-md flex items-center justify-center border border-line text-navy-600 shrink-0">{icon}</span>
      </div>
      <div className={cn('text-xl font-bold font-display mt-3 tracking-tightish', valueClass)}>{value}</div>
      <div className="text-[12px] text-navy-600 mt-1.5 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-navy-300" />{sub}
      </div>
    </div>
  );
}
