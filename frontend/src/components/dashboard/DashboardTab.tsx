'use client';

import { useState, useEffect } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
  ComposedChart, Bar,
} from 'recharts';
import {
  RefreshCw, Sparkles, Send, Target, Wallet, TrendingUp, Package,
  CheckCircle2, XCircle, AlertCircle, AlertTriangle, RotateCw,
} from '@/components/ui/icons';
import {
  getSystemStatus, triggerTelegramReport, getRevenueLive, getDataLatest, collectDataNow, getProfitLoss, runAiAnalysisApi, getMonthlyTrend, getInventoryAnalysis, getScrapeLog,
  ApiStatusData, RevenueData, DaySnapshot, ProfitLoss, MonthlyTrendPoint, InventoryAnalysis, ScrapeLogEntry,
} from '@/lib/api';
import { cn } from '@/lib/utils';
import TrendSection from './TrendSection';

interface DashboardTabProps {
  onAskAI:     (prompt: string) => void;
  onSwitchTab: (tabId: string) => void;
}

// 4.88 tỷ · 3.87 tỷ · 21 tr
function vndShort(n: number): string {
  if (!n) return '0';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return n.toLocaleString('vi-VN');
}

const CHANNELS = [
  { key: 'facebook' as const, label: 'Facebook', dot: 'bg-[#5266eb]' },
  { key: 'shopee'   as const, label: 'Shopee',   dot: 'bg-[#d8b878]' },
  { key: 'tiktok'   as const, label: 'TikTok',   dot: 'bg-rose-500' },
  { key: 'web'      as const, label: 'Website',  dot: 'bg-[#cdddff]' },
  { key: 'somi'     as const, label: 'Sỉ',       dot: 'bg-emerald-500' },
];

export default function DashboardTab({ onAskAI, onSwitchTab }: DashboardTabProps) {
  const [revenue, setRevenue]   = useState<RevenueData | null>(null);
  const [pl, setPl]             = useState<ProfitLoss | null>(null);
  const [trend, setTrend]       = useState<MonthlyTrendPoint[]>([]);
  const [snapshot, setSnapshot] = useState<DaySnapshot | null>(null);
  const [inv, setInv]           = useState<InventoryAnalysis | null>(null);
  const [apiStatus, setApiStatus] = useState<ApiStatusData | null>(null);
  const [scrapeLog, setScrapeLog] = useState<ScrapeLogEntry[]>([]);
  const [loading, setLoading]   = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [sending, setSending]   = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [toast, setToast]       = useState('');
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [allFailed, setAllFailed] = useState(false);

  const fetchAll = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const results = await Promise.allSettled([
      getRevenueLive(), getProfitLoss(), getMonthlyTrend(), getDataLatest(),
      getSystemStatus(), getInventoryAnalysis(), getScrapeLog(),
    ]);
    const [rev, plRes, trendRes, snap, st, invRes, logRes] = results;
    if (rev.status === 'fulfilled' && rev.value?.success)   setRevenue(rev.value.data);
    if (plRes.status === 'fulfilled' && plRes.value?.success) setPl(plRes.value.data);
    if (trendRes.status === 'fulfilled' && trendRes.value?.success) setTrend(trendRes.value.data);
    if (snap.status === 'fulfilled' && snap.value?.success)  setSnapshot(snap.value.data);
    if (st.status === 'fulfilled' && st.value?.success)      setApiStatus(st.value.data);
    if (invRes.status === 'fulfilled' && invRes.value?.success) setInv(invRes.value.data);
    if (logRes.status === 'fulfilled' && logRes.value?.success) setScrapeLog(logRes.value.data);
    setAllFailed(results.every((r) => r.status === 'rejected' || !r.value?.success));
    setLastSync(new Date());
    if (!quiet) setLoading(false);
  };

  // Realtime: đồng bộ Google Sheet mỗi 60s + mỗi khi quay lại tab
  useEffect(() => {
    fetchAll();
    const iv = setInterval(() => fetchAll(true), 60_000);
    const onFocus = () => fetchAll(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, []);

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 6000); };

  const handleCollect = async () => {
    setCollecting(true);
    try {
      const res = await collectDataNow();
      if (res.success) { flash('Đã quét & cập nhật dữ liệu mới nhất.'); await fetchAll(); }
      else {
        console.warn('Cảnh báo khi quét dữ liệu:', res.errors);
        flash('Đã quét nhưng một phần dữ liệu chưa lấy được. Thử lại sau ít phút hoặc kiểm tra kết nối Q-ERP.');
      }
    } catch { flash('Không thể quét dữ liệu. Kiểm tra backend.'); }
    finally { setCollecting(false); }
  };

  const handleSendReport = async () => {
    setSending(true);
    try {
      const res = await triggerTelegramReport();
      flash(res.success ? 'Đã gửi báo cáo qua Telegram.' : `Lỗi: ${res.error}`);
    } catch { flash('Không gửi được. Kiểm tra Telegram token.'); }
    finally { setSending(false); }
  };

  const handleAnalyze = async () => {
    setAnalyzing(true);
    try {
      const res = await runAiAnalysisApi();
      if (res.success) { flash('Đã phân tích AI xong.'); await fetchAll(true); }
      else flash('AI chưa phản hồi được.');
    } catch {
      flash('Chưa chạy được phân tích AI — cần nạp credit Claude (console.anthropic.com → Billing).');
    } finally { setAnalyzing(false); }
  };

  const totalChannel = revenue
    ? revenue.byChannel.facebook + revenue.byChannel.shopee + revenue.byChannel.tiktok + revenue.byChannel.web + (revenue.byChannel.somi ?? 0)
    : 0;
  const remaining = revenue ? Math.max(revenue.targetGMV - revenue.actualGMV, 0) : 0;

  const chartData = (revenue?.daily ?? []).map((d) => ({
    name: String(d.day),
    'Thực tế': d.actual,
    'Mục tiêu': d.target ?? 0,
  }));

  return (
    <div className="space-y-5">
      {/* ── Banner cảnh báo khi không lấy được dữ liệu ────── */}
      {allFailed && !loading && (
        <div className="glass-panel border border-amber-500/30 bg-amber-500/15 p-4 flex items-start gap-3">
          <AlertTriangle strokeWidth={1.75} className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Chưa lấy được dữ liệu</h3>
            <p className="text-[13px] text-[#c3c3cc] mt-0.5">Không kết nối được backend hoặc các nguồn dữ liệu. Kiểm tra kết nối rồi thử lại.</p>
          </div>
          <button onClick={() => fetchAll()}
            className="shrink-0 inline-flex items-center gap-1.5 text-xs font-semibold text-[#ededf3] bg-transparent border border-white/15 hover:bg-[#272735] px-3 py-2 rounded-md transition-all">
            <RotateCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
          </button>
        </div>
      )}

      {/* ── Hero ──────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-[#1e1e2a] to-[#171721] p-6 shadow-[0_10px_30px_rgba(0,0,0,.35)]">
        <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <span className="text-[#cdddff] font-semibold uppercase tracking-wide text-[11px]">
              Trung tâm điều hành HUSSIO
            </span>
            <h1 className="text-2xl font-bold font-display text-white mt-1 tracking-tightish">
              Doanh thu tháng {revenue?.month || 'Hiện tại'}
            </h1>
            <p className="text-sm text-[#c3c3cc] mt-1 leading-relaxed max-w-md">
              Dữ liệu doanh thu đa kênh từ Google Sheet · tồn kho từ Q-ERP · phân tích bằng AI.
            </p>
            <div className="flex items-center gap-1.5 mt-2 text-[12px] text-[#cdddff] font-medium">
              <span className="relative flex w-2 h-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-70 animate-ping" />
                <span className="relative inline-flex rounded-full w-2 h-2 bg-emerald-400" />
              </span>
              Realtime · tự đồng bộ Sheet mỗi 60s
              {lastSync && <span className="text-[#70707d]">· cập nhật {lastSync.toLocaleTimeString('vi-VN')}</span>}
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={handleCollect} disabled={collecting}
              className={cn('flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-all border border-white/20 text-white hover:bg-white/10', collecting && 'opacity-60 cursor-not-allowed')}>
              <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', collecting && 'animate-spin')} />
              {collecting ? 'Đang quét...' : 'Quét ngay'}
            </button>
            <button onClick={handleSendReport} disabled={sending}
              className={cn('flex items-center gap-2 px-4 py-2.5 rounded-md text-xs font-semibold transition-all border border-white/20 text-white hover:bg-white/10', sending && 'opacity-60 cursor-not-allowed')}>
              <Send strokeWidth={1.75} className="w-3.5 h-3.5" /> {sending ? 'Đang gửi...' : 'Gửi Telegram'}
            </button>
            <button onClick={() => onAskAI('Dựa trên doanh thu đa kênh và tồn kho hiện tại, hãy phân tích: kênh nào hiệu quả nhất, nên đẩy mạnh kênh/sản phẩm nào, và cảnh báo gì cần lưu ý trong tháng này.')}
              className="flex items-center gap-2 bg-[#5266eb] hover:brightness-110 text-white px-4 py-2.5 rounded-md text-xs font-semibold transition-all">
              <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> AI phân tích
            </button>
          </div>
        </div>
        {toast && (
          <div role="status" aria-live="polite" className="relative z-10 mt-3 text-xs font-medium text-white bg-white/10 border border-white/15 px-3 py-2 rounded-md w-fit">{toast}</div>
        )}
      </div>

      {/* ── KPI doanh thu ─────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 stagger-in">
        <Kpi icon={<Wallet strokeWidth={1.75} className="w-4 h-4" />} label="Doanh thu đã đạt"
          value={loading || allFailed ? '—' : vndShort(revenue?.actualGMV ?? 0) + ' đ'}
          sub={`${revenue?.pctTarget ?? 0}% mục tiêu`} valueClass="text-[#ededf3]" />
        <Kpi icon={<Target strokeWidth={1.75} className="w-4 h-4" />} label="Mục tiêu GMV"
          value={loading || allFailed ? '—' : vndShort(revenue?.targetGMV ?? 0) + ' đ'}
          sub="Mục tiêu tháng này" valueClass="text-[#ededf3]" />
        <Kpi icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4" />} label="Còn cách mục tiêu"
          value={loading || allFailed ? '—' : vndShort(remaining) + ' đ'}
          sub={remaining > 0 ? 'Cần thêm để đạt target' : 'Đã đạt mục tiêu'}
          valueClass={remaining > 0 ? 'text-amber-400' : 'text-emerald-400'} />
        <Kpi icon={<Package strokeWidth={1.75} className="w-4 h-4" />} label="Tồn kho SKU"
          value={loading || allFailed ? '—' : (inv?.totalSkus ?? snapshot?.inventory?.totalSkus ?? 0).toLocaleString('vi-VN')}
          sub={inv ? `${inv.lowStockCount} sắp hết · ${inv.slowCount} bán chậm` : (snapshot?.inventory ? `${snapshot.inventory.lowStockCount} cảnh báo` : 'Chưa có dữ liệu kho')}
          valueClass="text-[#ededf3]" onClick={() => onSwitchTab('analysis')} />
      </div>

      {/* ── % Target bar ──────────────────────────────────── */}
      {revenue && (
        <div className="glass-panel p-5">
          <div className="flex justify-between items-center mb-2">
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Tiến độ mục tiêu tháng</h3>
            <span className="text-sm font-bold text-[#ededf3]">{revenue.pctTarget}%</span>
          </div>
          <div className="h-3 bg-[#272735] rounded-full overflow-hidden border border-white/10">
            <div className="h-full bg-[#5266eb] rounded-full transition-all"
              style={{ width: `${Math.min(revenue.pctTarget, 100)}%` }} />
          </div>
          <div className="flex justify-between text-[13px] text-[#c3c3cc] mt-1.5">
            <span>Đã đạt: <strong className="text-[#ededf3]">{vndShort(revenue.actualGMV)} đ</strong></span>
            <span>Mục tiêu: <strong className="text-[#ededf3]">{vndShort(revenue.targetGMV)} đ</strong></span>
          </div>
        </div>
      )}

      {/* ── Cảnh báo & Dự báo thông minh ──────────────────── */}
      {revenue && <SmartInsights revenue={revenue} />}

      {/* ── Xu hướng kho theo ngày (biểu đồ) ──────────────── */}
      <TrendSection />

      {/* ── Chart theo ngày + Doanh thu theo kênh ─────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 glass-panel p-5">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="text-sm font-bold font-display text-[#ededf3]">Doanh thu theo ngày</h3>
              <p className="text-[12px] text-[#c3c3cc] mt-0.5">Thực tế vs Mục tiêu</p>
            </div>
            <button onClick={() => fetchAll()} title="Làm mới biểu đồ" aria-label="Làm mới biểu đồ" className="text-[#c3c3cc] hover:text-[#ededf3] transition-colors"><RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /></button>
          </div>
          {loading ? (
            <div className="skeleton h-56 rounded-md" />
          ) : chartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-[#c3c3cc] text-sm">Chưa có dữ liệu doanh thu theo ngày.</div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
                  <XAxis dataKey="name" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={10} tickLine={false} axisLine={false}
                    tickFormatter={(v) => v >= 1e6 ? `${Math.round(v / 1e6)}tr` : String(v)} width={38} />
                  <Tooltip
                    contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
                    formatter={(v: number) => vndShort(v) + ' đ'} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line type="monotone" dataKey="Mục tiêu" stroke="#d8b878" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
                  <Line type="monotone" dataKey="Thực tế" stroke="#5266eb" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Doanh thu theo kênh */}
        <div className="glass-panel p-5 flex flex-col">
          <h3 className="text-sm font-bold font-display text-[#ededf3] mb-4">Doanh thu theo kênh</h3>
          {loading ? (
            <div className="flex-1 space-y-3">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-9 rounded-md" />)}</div>
          ) : revenue ? (
            <div className="flex-1 space-y-3">
              {CHANNELS.map((ch) => {
                const val = revenue.byChannel[ch.key] ?? 0;
                const pct = totalChannel > 0 ? Math.round((val / totalChannel) * 100) : 0;
                return (
                  <div key={ch.key}>
                    <div className="flex justify-between items-center text-xs mb-1">
                      <span className="flex items-center gap-1.5 text-[#c3c3cc] font-medium">
                        <span className={cn('w-2 h-2 rounded-full', ch.dot)} />{ch.label}
                      </span>
                      <span className=" text-[#ededf3] font-semibold">{vndShort(val)} đ</span>
                    </div>
                    <div className="h-1.5 bg-[#272735] rounded-full overflow-hidden">
                      <div className={cn('h-full rounded-full', ch.dot)} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[#c3c3cc] text-xs text-center">Chưa lấy được doanh thu.<br />Bấm "Quét ngay".</div>
          )}
        </div>
      </div>

      {/* ── So sánh tháng này vs tháng trước ─────────────── */}
      {trend.length >= 2 && <MonthlyComparisonSection data={trend} />}

      {/* ── Xu hướng theo tháng (2026 vs 2025) ─────────────── */}
      {trend.length > 0 && <MonthlyTrendSection data={trend} />}

      {/* ── Lời/Lỗ theo kênh ──────────────────────────────── */}
      <div className="glass-panel p-5">
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-4">
          <div>
            <h3 className="text-sm font-bold font-display text-[#ededf3]">Lời / Lỗ theo kênh (tạm tính)</h3>
            <p className="text-[12px] text-[#c3c3cc] mt-0.5">Chi phí = % kế hoạch × doanh thu thực · gồm giá vốn + chi phí bán hàng</p>
          </div>
          {pl && (
            <div className="text-right">
              <span className="text-[12px] text-[#c3c3cc] block">Lợi nhuận tạm tính tháng</span>
              <span className={cn('text-lg font-bold tnum', pl.totals.profit >= 0 ? 'text-emerald-400' : 'text-rose-400')}>
                {vndShort(pl.totals.profit)} đ <span className="text-xs">({pl.totals.marginPct}%)</span>
              </span>
            </div>
          )}
        </div>
        {loading ? (
          <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-9 rounded-md" />)}</div>
        ) : pl ? (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[12px] text-[#c3c3cc]">
                  <th className="py-2 pr-3 font-semibold whitespace-nowrap">Kênh</th>
                  <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Doanh thu</th>
                  <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Giá vốn</th>
                  <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Chi phí BH</th>
                  <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Lợi nhuận</th>
                  <th className="py-2 pl-3 font-semibold text-right whitespace-nowrap">Biên</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {pl.channels.map((c) => (
                  <tr key={c.channel} className="border-b border-white/10">
                    <td className="py-2.5 pr-3 font-medium text-[#ededf3] whitespace-nowrap">{c.channel}</td>
                    <td className="py-2.5 px-3 text-right text-[#ededf3] whitespace-nowrap">{vndShort(c.revenue)}</td>
                    <td className="py-2.5 px-3 text-right text-[#c3c3cc] whitespace-nowrap">{vndShort(c.cogs)}</td>
                    <td className="py-2.5 px-3 text-right text-[#c3c3cc] whitespace-nowrap">{vndShort(c.sellCost)}</td>
                    <td className={cn('py-2.5 px-3 text-right font-semibold whitespace-nowrap', c.profit >= 0 ? 'text-emerald-400' : 'text-rose-400')}>{vndShort(c.profit)}</td>
                    <td className={cn('py-2.5 pl-3 text-right font-semibold whitespace-nowrap', c.marginPct >= 0 ? 'text-emerald-400' : 'text-rose-400')}>{c.marginPct}%</td>
                  </tr>
                ))}
                <tr className="font-bold text-[#ededf3] bg-[#272735]/50">
                  <td className="py-2.5 pr-3 whitespace-nowrap">Tổng</td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">{vndShort(pl.totals.revenue)}</td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">{vndShort(pl.totals.cogs)}</td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">{vndShort(pl.totals.sellCost)}</td>
                  <td className={cn('py-2.5 px-3 text-right whitespace-nowrap', pl.totals.profit >= 0 ? 'text-emerald-400' : 'text-rose-400')}>{vndShort(pl.totals.profit)}</td>
                  <td className={cn('py-2.5 pl-3 text-right whitespace-nowrap', pl.totals.marginPct >= 0 ? 'text-emerald-400' : 'text-rose-400')}>{pl.totals.marginPct}%</td>
                </tr>
              </tbody>
            </table>
            <p className="text-[12px] text-[#c3c3cc] mt-3 italic">{pl.note}</p>
          </div>
        ) : (
          <div className="text-center py-6 text-[#c3c3cc] text-sm">Chưa tính được lời/lỗ. Bấm "Quét ngay".</div>
        )}
      </div>

      {/* ── AI khuyến nghị + Trạng thái hệ thống ──────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 glass-panel p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold font-display text-[#ededf3] flex items-center gap-2">
              <Sparkles strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" /> Khuyến nghị AI
            </h3>
            {snapshot?.ai && (
              <button onClick={handleAnalyze} disabled={analyzing}
                className="inline-flex items-center gap-1 text-[12px] text-[#c3c3cc] hover:text-[#ededf3] disabled:opacity-50">
                <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', analyzing && 'animate-spin')} /> Phân tích lại
              </button>
            )}
          </div>
          {snapshot?.ai ? (
            <div className="space-y-3 text-sm text-[#ededf3]">
              <p className="leading-relaxed">{snapshot.ai.summary}</p>
              {snapshot.ai.restockSuggest?.length > 0 && (
                <div><span className="text-xs font-semibold text-[#ededf3]">Nên nhập:</span>
                  <ul className="list-disc ml-5 mt-1 text-[13px] text-[#c3c3cc]">{snapshot.ai.restockSuggest.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
              )}
              {snapshot.ai.slowMovers?.length > 0 && (
                <div><span className="text-xs font-semibold text-[#ededf3]">Hàng chậm / nên né:</span>
                  <ul className="list-disc ml-5 mt-1 text-[13px] text-[#c3c3cc]">{snapshot.ai.slowMovers.map((s, i) => <li key={i}>{s}</li>)}</ul></div>
              )}
              {snapshot.ai.channelInsight && (
                <div><span className="text-xs font-semibold text-[#ededf3]">Kênh &amp; chiến dịch:</span>
                  <p className="text-[13px] text-[#c3c3cc] mt-1 leading-relaxed">{snapshot.ai.channelInsight}</p></div>
              )}
              <p className="text-[12px] text-[#70707d] pt-1">Phân tích lúc {new Date(snapshot.ai.generatedAt).toLocaleString('vi-VN')}</p>
            </div>
          ) : (
            <div className="text-center py-8">
              <p className="text-sm text-[#c3c3cc] mb-3">Chưa có phân tích AI cho dữ liệu hôm nay.</p>
              <button onClick={handleAnalyze} disabled={analyzing}
                className="inline-flex items-center gap-1.5 text-xs text-white bg-[#5266eb] hover:brightness-110 px-4 py-2 rounded-md transition-all font-semibold disabled:opacity-60">
                <Sparkles strokeWidth={1.75} className={cn('w-3.5 h-3.5', analyzing && 'animate-pulse')} /> {analyzing ? 'Đang phân tích...' : 'Chạy phân tích AI'}
              </button>
            </div>
          )}
        </div>

        <div className="glass-panel p-5 flex flex-col gap-4">
          <div>
            <h3 className="text-sm font-bold font-display text-[#ededf3] mb-3">Trạng thái hệ thống</h3>
            <div className="space-y-2.5">
              {loading ? (
                Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-8 rounded-md" />)
              ) : apiStatus ? (
                Object.entries(apiStatus).map(([k, s]) => <StatusRow key={k} label={s.label} ok={s.ok} />)
              ) : (
                <div className="text-center py-4 text-xs text-[#c3c3cc]">Không kết nối được backend.</div>
              )}
              {snapshot && (
                <div className="pt-2 mt-1 border-t border-white/10 text-[12px] text-[#c3c3cc] flex items-center gap-1.5">
                  <CheckCircle2 strokeWidth={1.75} className="w-3 h-3 text-emerald-400" />
                  Cập nhật: {new Date(snapshot.scrapedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </div>
              )}
            </div>
          </div>

          {/* Lịch sử quét Q-ERP */}
          {scrapeLog.length > 0 && (
            <div className="border-t border-white/10 pt-4">
              <h4 className="text-[12px] font-bold text-[#ededf3] mb-2">Lịch sử quét Q-ERP</h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {scrapeLog.slice(0, 6).map((entry, i) => (
                  <div key={i} className={cn(
                    'flex items-start gap-2 text-[11px] px-2 py-1.5 rounded-md',
                    entry.success ? 'bg-emerald-500/15' : 'bg-rose-500/15',
                  )}>
                    {entry.success
                      ? <CheckCircle2 strokeWidth={1.75} className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
                      : <XCircle      strokeWidth={1.75} className="w-3 h-3 text-rose-400 shrink-0 mt-0.5" />
                    }
                    <div className="min-w-0">
                      <p className={cn('font-semibold leading-tight', entry.success ? 'text-emerald-400' : 'text-rose-400')}>
                        {entry.success ? `${entry.skuCount.toLocaleString('vi-VN')} SKU` : 'Thất bại'}
                        {entry.durationMs ? ` · ${Math.round(entry.durationMs / 1000)}s` : ''}
                      </p>
                      <p className="text-[#70707d] mt-0.5 truncate">
                        {new Date(entry.ts).toLocaleString('vi-VN')}
                      </p>
                      {!entry.success && entry.errors[0] && (
                        <p className="text-rose-400 truncate">{entry.errors[0]}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** So sánh tháng này vs tháng trước từ dữ liệu xu hướng */
function MonthlyComparisonSection({ data }: { data: MonthlyTrendPoint[] }) {
  // Lấy 2 tháng gần nhất có actual2026 > 0
  const withActual = [...data].filter((p) => p.actual2026 > 0).sort((a, b) => b.month - a.month);
  if (withActual.length < 2) return null;
  const curr = withActual[0];
  const prev = withActual[1];
  const diff = curr.actual2026 - prev.actual2026;
  const diffPct = prev.actual2026 > 0 ? Math.round((diff / prev.actual2026) * 1000) / 10 : null;
  const up = diff >= 0;

  const barData = [
    { name: 'T' + prev.month, value: prev.actual2026, target: prev.target2026 },
    { name: 'T' + curr.month, value: curr.actual2026, target: curr.target2026 },
  ];

  return (
    <div className="glass-panel p-5">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold font-display text-[#ededf3]">
            So sánh T{curr.month} vs T{prev.month}
          </h3>
          <p className="text-[13px] text-[#c3c3cc] mt-0.5">Doanh thu thực tế tháng này vs tháng trước</p>
        </div>
        {diffPct !== null && (
          <div className="flex items-center gap-2 shrink-0">
            <span className={cn(
              'inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm font-bold',
              up ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400',
            )}>
              {up ? '▲' : '▼'} {Math.abs(diffPct)}%
            </span>
            <span className="text-[12px] text-[#c3c3cc]">so tháng trước</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
        <div className="rounded-md border border-white/10 p-4 bg-[#272735]/40">
          <div className="text-[12px] text-[#c3c3cc] mb-1">Tháng {prev.month}</div>
          <div className="text-xl font-bold text-[#ededf3] tnum">{vndShort(prev.actual2026)} đ</div>
          <div className="text-[12px] text-[#c3c3cc] mt-1">Target: {vndShort(prev.target2026)} đ · {prev.pctTarget}%</div>
        </div>
        <div className="rounded-md border border-white/10 p-4 bg-[#272735]/40">
          <div className="text-[12px] text-[#c3c3cc] mb-1">Tháng {curr.month}</div>
          <div className="text-xl font-bold text-[#ededf3] tnum">{vndShort(curr.actual2026)} đ</div>
          <div className="text-[12px] text-[#c3c3cc] mt-1">Target: {vndShort(curr.target2026)} đ · {curr.pctTarget}%</div>
        </div>
        <div className={cn(
          'rounded-md border p-4',
          up ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-rose-500/15 border-rose-500/30',
        )}>
          <div className="text-[12px] text-[#c3c3cc] mb-1">Chênh lệch</div>
          <div className={cn('text-xl font-bold tnum', up ? 'text-emerald-400' : 'text-rose-400')}>
            {up ? '+' : ''}{vndShort(diff)} đ
          </div>
          <div className={cn('text-[12px] mt-1', up ? 'text-emerald-400' : 'text-rose-400')}>
            {diffPct !== null && `${up ? '+' : ''}${diffPct}% so tháng ${prev.month}`}
          </div>
        </div>
      </div>

      <div className="h-40 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={barData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis dataKey="name" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={11} tickLine={false} axisLine={false}
              tickFormatter={(v) => v >= 1e9 ? `${(v / 1e9).toFixed(1)}t` : v >= 1e6 ? `${Math.round(v / 1e6)}tr` : String(v)} width={40} />
            <Tooltip
              contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
              formatter={(v: number) => vndShort(v) + ' đ'} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="value" name="Thực tế" fill="#5266eb" radius={[4, 4, 0, 0]} />
            <Line type="monotone" dataKey="target" name="Mục tiêu" stroke="#d8b878" strokeWidth={1.5} strokeDasharray="4 3" dot={{ fill: '#d8b878', r: 4 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MonthlyTrendSection({ data }: { data: MonthlyTrendPoint[] }) {
  const chartData = data.map((p) => ({
    name: 'T' + p.month,
    'Năm 2026': p.actual2026,
    'Năm 2025': p.actual2025,
    'Mục tiêu': p.target2026,
  }));
  // YoY trung bình các tháng đã có thực tế 2026
  const withYoY = data.filter((p) => p.growthYoY !== null);
  const avgYoY = withYoY.length > 0
    ? Math.round((withYoY.reduce((s, p) => s + (p.growthYoY ?? 0), 0) / withYoY.length) * 10) / 10
    : null;

  return (
    <div className="glass-panel p-5">
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold font-display text-[#ededf3]">Xu hướng theo tháng · 2026 so với 2025</h3>
          <p className="text-[13px] text-[#c3c3cc] mt-0.5">Doanh thu thực tế từng tháng + mục tiêu (từ Google Sheet)</p>
        </div>
        {avgYoY !== null && (
          <div className="text-right">
            <span className="text-[12px] text-[#c3c3cc] block">Tăng trưởng TB so cùng kỳ 2025</span>
            <span className={cn('text-lg font-bold tnum', avgYoY >= 0 ? 'text-emerald-400' : 'text-rose-400')}>
              {avgYoY >= 0 ? '+' : ''}{avgYoY}%
            </span>
          </div>
        )}
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" vertical={false} />
            <XAxis dataKey="name" stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={12} tickLine={false} axisLine={false} />
            <YAxis stroke="rgba(255,255,255,0.12)" tick={{ fill: '#70707d' }} fontSize={11} tickLine={false} axisLine={false}
              tickFormatter={(v) => v >= 1e9 ? `${(v / 1e9).toFixed(1)}t` : v >= 1e6 ? `${Math.round(v / 1e6)}tr` : String(v)} width={40} />
            <Tooltip
              contentStyle={{ background: '#1e1e2a', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#ededf3', fontSize: 12 }}
              formatter={(v: number) => vndShort(v) + ' đ'} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="Năm 2025" fill="#c3c3cc" radius={[3, 3, 0, 0]} />
            <Bar dataKey="Năm 2026" fill="#5266eb" radius={[3, 3, 0, 0]} />
            <Line type="monotone" dataKey="Mục tiêu" stroke="#d8b878" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function SmartInsights({ revenue }: { revenue: RevenueData }) {
  const daily = revenue.daily ?? [];
  const daysWithData = daily.filter((d) => d.actual > 0).length;
  const daysInMonth  = daily.length || 30;
  const avgPerDay    = daysWithData > 0 ? revenue.actualGMV / daysWithData : 0;
  const projected    = Math.round(avgPerDay * daysInMonth);
  const projectedPct = revenue.targetGMV > 0 ? Math.round((projected / revenue.targetGMV) * 1000) / 10 : 0;
  const remainingDays = Math.max(daysInMonth - daysWithData, 0);
  const gap          = Math.max(revenue.targetGMV - revenue.actualGMV, 0);
  const neededPerDay = remainingDays > 0 ? Math.round(gap / remainingDays) : 0;
  const onTrack = projectedPct >= 100;
  const close   = projectedPct >= 90 && projectedPct < 100;
  const toneText = onTrack ? 'text-emerald-400' : close ? 'text-amber-400' : 'text-rose-400';
  const toneBox  = onTrack ? 'bg-emerald-500/15 text-emerald-400' : close ? 'bg-amber-500/15 text-amber-400' : 'bg-rose-500/15 text-rose-400';

  return (
    <div className="glass-panel p-5">
      <h3 className="text-sm font-bold font-display text-[#ededf3] mb-1">Cảnh báo &amp; Dự báo thông minh</h3>
      <p className="text-[13px] text-[#c3c3cc] mb-4">Dựa trên nhịp độ bán {daysWithData} ngày đầu tháng</p>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-md border border-white/10 p-4 bg-[#272735]/40">
          <div className="text-[13px] text-[#c3c3cc] mb-1">Dự báo cuối tháng</div>
          <div className={cn('text-xl font-bold tnum', toneText)}>{vndShort(projected)} đ</div>
          <div className="text-[13px] text-[#c3c3cc] mt-1">≈ {projectedPct}% mục tiêu</div>
        </div>
        <div className="rounded-md border border-white/10 p-4 bg-[#272735]/40">
          <div className="text-[13px] text-[#c3c3cc] mb-1">Cần bán mỗi ngày để đạt target</div>
          <div className="text-xl font-bold text-[#ededf3] tnum">{vndShort(neededPerDay)} đ</div>
          <div className="text-[13px] text-[#c3c3cc] mt-1">trong {remainingDays} ngày còn lại</div>
        </div>
        <div className="rounded-md border border-white/10 p-4 bg-[#272735]/40">
          <div className="text-[13px] text-[#c3c3cc] mb-1">Nhịp độ hiện tại (TB/ngày)</div>
          <div className="text-xl font-bold text-[#ededf3] tnum">{vndShort(Math.round(avgPerDay))} đ</div>
          <div className="text-[13px] text-[#c3c3cc] mt-1">{neededPerDay > avgPerDay ? 'cần tăng tốc' : 'đang giữ tốt nhịp'}</div>
        </div>
      </div>

      <div className={cn('mt-4 rounded-md px-4 py-3 text-sm flex items-start gap-2', toneBox)}>
        <AlertCircle strokeWidth={1.75} className="w-4 h-4 mt-0.5 shrink-0" />
        <span>
          {onTrack
            ? `Đang vượt nhịp — theo đà này sẽ đạt khoảng ${projectedPct}% mục tiêu cuối tháng.`
            : close
              ? `Sát mục tiêu (dự báo ${projectedPct}%). Cần bán ${vndShort(neededPerDay)} đ/ngày trong ${remainingDays} ngày tới để cán đích.`
              : `Đang chậm so với mục tiêu (dự báo ${projectedPct}%). Cần đẩy mạnh ${vndShort(neededPerDay)} đ/ngày — cao hơn nhịp hiện tại ${vndShort(Math.round(avgPerDay))} đ/ngày.`}
        </span>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value, sub, valueClass, onClick }: {
  icon: React.ReactNode; label: string; value: string; sub: string; valueClass: string; onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="flex justify-between items-start">
        <span className="text-[12px] font-semibold text-[#c3c3cc] leading-tight">{label}</span>
        <span className="bg-[#272735] w-8 h-8 rounded-md flex items-center justify-center border border-white/10 text-[#c3c3cc] shrink-0">{icon}</span>
      </div>
      <div className={cn('text-2xl font-bold font-display mt-4 tracking-tightish', valueClass)}>{value}</div>
      <div className="text-[12px] text-[#c3c3cc] mt-1.5 flex items-center gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-[#70707d]" />{sub}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label={`${label} — xem phân tích tồn kho`}
        className="glass-panel p-5 text-left transition-all duration-200 cursor-pointer hover:shadow-[0_10px_30px_rgba(0,0,0,.35)] hover:-translate-y-0.5">
        {inner}
      </button>
    );
  }
  return (
    <div className="glass-panel p-5 transition-all duration-200">
      {inner}
    </div>
  );
}

function StatusRow({ label, ok }: { label: string; ok: boolean }) {
  return (
    <div className={cn('flex items-center justify-between px-3 py-2 rounded-md border text-xs', ok ? 'bg-emerald-500/15 border-emerald-500/30' : 'bg-[#272735] border-white/10')}>
      <span className="text-[#ededf3] font-medium truncate">{label}</span>
      {ok ? (
        <span className="flex items-center gap-1 text-emerald-400 font-semibold shrink-0"><CheckCircle2 strokeWidth={1.75} className="w-3 h-3" /> OK</span>
      ) : (
        <span className="flex items-center gap-1 text-[#c3c3cc] shrink-0"><XCircle strokeWidth={1.75} className="w-3 h-3" /> Chưa cấu hình</span>
      )}
    </div>
  );
}
