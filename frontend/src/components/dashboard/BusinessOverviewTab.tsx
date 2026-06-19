'use client';

import { useState, useEffect } from 'react';
import {
  TrendingUp, Sparkles, RotateCw, Wallet, Megaphone, Boxes, Store,
  AlertTriangle, Activity,
} from '@/components/ui/icons';
import {
  getBusinessOverview, scrapeOverviewNow, getBusinessOverviewRaw, BusinessOverview, ShopRankRow,
} from '@/lib/api';
import QerpConnect from './QerpConnect';
import { cn } from '@/lib/utils';

interface BusinessOverviewTabProps {
  onAskAI: (prompt: string) => void;
}

function vndShort(n?: number): string {
  if (n == null) return '—';            // chỉ '—' khi THIẾU dữ liệu; 0 là số thật
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr';
  return n.toLocaleString('vi-VN');
}
const numVN = (n?: number) => (n ?? 0).toLocaleString('vi-VN');
const pct   = (n?: number) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n}%`);

export default function BusinessOverviewTab({ onAskAI }: BusinessOverviewTabProps) {
  const [data, setData] = useState<BusinessOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [scraping, setScraping] = useState(false);
  const [msg, setMsg] = useState('');
  const [rawText, setRawText] = useState('');
  const [rawLoading, setRawLoading] = useState(false);
  const [fetchError, setFetchError] = useState(false);

  // Tải dữ liệu thô THEO YÊU CẦU (không nằm trong payload mặc định, tránh render nặng)
  const loadRaw = async () => {
    if (rawText) { setRawText(''); return; }   // bấm lần 2 → ẩn
    setRawLoading(true);
    const res = await getBusinessOverviewRaw();
    if (res?.success && res.data) {
      const full = JSON.stringify(res.data, null, 2);
      setRawText(full.length > 60000 ? full.slice(0, 60000) + '\n… (cắt bớt — xem đầy đủ tại data/qerp-console-raw.json)' : full);
    } else {
      setRawText('// Chưa có dữ liệu thô. Bấm "Quét tổng quan" trước.');
    }
    setRawLoading(false);
  };

  const fetchData = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const res = await getBusinessOverview();
      if (res?.success) setData(res.data);
      setFetchError(false);
    } catch {
      setFetchError(true);
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const iv = setInterval(() => fetchData(true), 5 * 60 * 1000);
    const onFocus = () => fetchData(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
  }, []);

  const handleScrape = async () => {
    setScraping(true);
    setMsg('Đang quét tổng quan kinh doanh từ Q-ERP (cửa sổ Chrome mở trên máy chủ ~20s)…');
    try {
      const res = await scrapeOverviewNow();
      if (res.success && res.data) { setData(res.data); setMsg('Đã cập nhật tổng quan kinh doanh.'); }
      else setMsg(`Quét lỗi: ${res.error || 'cần đăng nhập Q-ERP trước.'}`);
    } catch {
      setMsg('Quét lỗi — có thể phiên Q-ERP đã hết hạn. Bấm "Đăng nhập Q-ERP".');
    } finally { setScraping(false); }
  };

  const askAI = () => {
    onAskAI(
      'Dựa trên TỔNG QUAN KINH DOANH realtime (doanh số hôm nay, lãi gộp & tỷ suất, chi phí quảng cáo & ROAS, ' +
      'xếp hạng shop, tồn đọng): hãy chẩn đoán tình hình hôm nay, chỉ ra điểm bất thường đáng chú ý nhất, ' +
      'và đề xuất 3 việc cần làm ngay để cải thiện doanh thu/lợi nhuận.'
    );
  };

  const normalizedCount = data ? [
    data.revenueToday, data.grossProfit, data.adsCost, data.inventoryValue, data.shopRanking?.length,
  ].filter((v) => v != null && v !== 0).length : 0;

  return (
    <div className="space-y-5">
      <QerpConnect onScraped={() => fetchData(true)} />

      {/* Thanh quét tổng quan riêng (console/*) */}
      <div className="glass-panel px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity strokeWidth={2} className="w-4 h-4 text-[#c3c3cc] shrink-0" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[#ededf3] leading-tight">Tổng quan kinh doanh (Q-ERP console)</div>
            <div role="status" aria-live="polite" className="text-[12px] text-[#c3c3cc] leading-tight mt-0.5 truncate">
              {msg || (data
                ? `Cập nhật lúc ${new Date(data.scrapedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${data.capturedEndpoints.length} nguồn`
                : 'Chưa có dữ liệu — bấm "Quét tổng quan".')}
            </div>
          </div>
        </div>
        <button onClick={handleScrape} disabled={scraping}
          className={cn('inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-all bg-[#5266eb] text-white hover:brightness-110', scraping && 'opacity-60 cursor-not-allowed')}>
          <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', scraping && 'animate-spin')} /> {scraping ? 'Đang quét…' : 'Quét tổng quan'}
        </button>
      </div>

      {loading ? (
        <>
          <div className="skeleton h-28 rounded-xl" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>
          <div className="skeleton h-72 rounded-xl" />
        </>
      ) : !data ? (
        <div className="glass-panel p-10 text-center max-w-xl mx-auto">
          <TrendingUp strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#ededf3] font-display">Chưa có tổng quan kinh doanh</h3>
          <p className="text-sm text-[#c3c3cc] mt-1.5 leading-relaxed">
            Cần phiên Q-ERP. Dùng thanh phía trên: bấm <strong>“Đăng nhập Q-ERP”</strong> rồi <strong>“Quét tổng quan”</strong>.
          </p>
          {fetchError && (
            <button onClick={() => fetchData()}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#ededf3] bg-transparent border border-white/15 hover:bg-[#272735] px-3 py-1.5 rounded-md transition-colors">
              Không kết nối được máy chủ — thử Tải lại
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Hero — doanh số hôm nay */}
          <div className="relative overflow-hidden rounded-xl bg-[#1e1e2a] p-6 shadow-[0_10px_30px_rgba(0,0,0,.35)]">
            <div className="relative z-10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <span className="text-[12px] text-[#cdddff] font-semibold">Doanh số hôm nay · realtime Q-ERP</span>
                <h1 className="text-2xl font-bold font-display text-white mt-1 tracking-tightish">
                  {data.revenueToday != null ? vndShort(data.revenueToday) + ' đ' : 'Chưa có số liệu hôm nay'}
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-[12px] text-[#c3c3cc] font-medium">
                  {data.revenueYesterday != null && <span>Hôm qua: {vndShort(data.revenueYesterday)}đ</span>}
                  {data.revenueChainPct != null && (
                    <span className={cn('inline-flex items-center gap-1', data.revenueChainPct >= 0 ? 'text-emerald-400' : 'text-rose-400')}>
                      <TrendingUp strokeWidth={2} className="w-3.5 h-3.5" /> {pct(data.revenueChainPct)} so cùng kỳ
                    </span>
                  )}
                  {data.grossProfit != null && <span>Lãi gộp: {vndShort(data.grossProfit)}đ{data.grossMarginPct != null ? ` (${data.grossMarginPct}%)` : ''}</span>}
                </div>
              </div>
              <button onClick={askAI}
                className="flex items-center gap-2 bg-[#5266eb] hover:brightness-110 text-white px-4 py-2.5 rounded-md text-xs font-semibold transition-all shrink-0">
                <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> AI chẩn đoán hôm nay
              </button>
            </div>
          </div>

          {/* KPI */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 stagger-in">
            <Kpi icon={<TrendingUp strokeWidth={1.75} className="w-4 h-4" />} label="Lãi gộp"
              value={data.grossProfit != null ? vndShort(data.grossProfit) + ' đ' : '—'}
              sub={data.grossMarginPct != null ? `tỷ suất ${data.grossMarginPct}%` : 'chưa có'} valueClass="text-emerald-400" />
            <Kpi icon={<Megaphone strokeWidth={1.75} className="w-4 h-4" />} label="Chi phí quảng cáo"
              value={data.adsCost != null ? vndShort(data.adsCost) + ' đ' : '—'}
              sub={data.acosPct != null ? `ACOS ${data.acosPct}%` : 'chưa có'} valueClass="text-rose-400" />
            <Kpi icon={<Wallet strokeWidth={1.75} className="w-4 h-4" />} label="ROAS"
              value={data.roas != null ? `${data.roas}x` : '—'}
              sub="doanh thu / chi phí ads" valueClass="text-[#ededf3]" />
            <Kpi icon={<Boxes strokeWidth={1.75} className="w-4 h-4" />} label="Tổng giá trị tồn"
              value={data.inventoryValue != null ? vndShort(data.inventoryValue) + ' đ' : '—'}
              sub="theo console Q-ERP" valueClass="text-[#ededf3]" />
          </div>

          {/* Tồn đọng */}
          {data.backlog && (data.backlog.purchase != null || data.backlog.cs != null || data.backlog.payment != null) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
              <MiniStat label="Tồn đọng mua hàng" value={numVN(data.backlog.purchase)} />
              <MiniStat label="Tồn đọng CSKH"     value={numVN(data.backlog.cs)} />
              <MiniStat label="Tồn đọng thanh toán" value={numVN(data.backlog.payment)} />
            </div>
          )}

          {/* Đơn lỗi cần xử lý */}
          {data.orderExceptions && (
            (data.orderExceptions.refund ?? 0) + (data.orderExceptions.lateDelivery ?? 0) +
            (data.orderExceptions.shipError ?? 0) + (data.orderExceptions.wmsError ?? 0) > 0
          ) && (
            <div className="glass-panel p-5 border-t-2 border-t-rose-400">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-rose-400" />
                <h3 className="text-sm font-bold font-display text-[#ededf3]">Đơn lỗi cần xử lý</h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <MiniStat label="Hoàn tiền / Trace lỗi" value={numVN(data.orderExceptions.refund)} />
                <MiniStat label="Giao trễ chờ duyệt"     value={numVN(data.orderExceptions.lateDelivery)} />
                <MiniStat label="Ship online lỗi"        value={numVN(data.orderExceptions.shipError)} />
                <MiniStat label="Gửi WMS lỗi"            value={numVN(data.orderExceptions.wmsError)} />
              </div>
            </div>
          )}

          {/* Xếp hạng shop */}
          {data.shopRanking && data.shopRanking.length > 0 && (
            <ShopRankingTable rows={data.shopRanking} />
          )}

          {/* Trạng thái dữ liệu — minh bạch khi ánh xạ chưa đủ */}
          {(normalizedCount === 0 || data.note) && (
            <div className="glass-panel p-4 border-l-2 border-l-amber-400">
              <div className="flex items-start gap-2">
                <AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
                <div className="text-[12px] text-[#c3c3cc] leading-relaxed">
                  <strong>Đang tinh chỉnh ánh xạ trường.</strong> Đã bắt được {data.capturedEndpoints.length} endpoint từ Q-ERP console,
                  nhưng một số số chưa khớp tên trường. {data.note || ''} Xem dữ liệu thô bên dưới để chốt ánh xạ (file <code>data/qerp-console-raw.json</code>).
                </div>
              </div>
            </div>
          )}

          {/* Nguồn đã bắt + raw (tải theo yêu cầu) */}
          <div className="glass-panel p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold font-display text-[#ededf3]">Nguồn dữ liệu đã bắt ({data.capturedEndpoints.length})</h3>
              <button onClick={loadRaw} disabled={rawLoading}
                className="text-[12px] font-semibold text-[#c3c3cc] bg-transparent border border-white/15 hover:bg-[#272735] px-2.5 py-1 rounded-md transition-colors disabled:opacity-60">
                {rawLoading ? 'Đang tải…' : rawText ? 'Ẩn dữ liệu thô' : 'Xem dữ liệu thô'}
              </button>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {data.capturedEndpoints.map((e) => (
                <span key={e} className="text-[11px] font-mono bg-[#272735] border border-white/10 px-2 py-0.5 rounded text-[#c3c3cc]">{e}</span>
              ))}
            </div>
            {rawText && (
              <pre className="mt-3 max-h-80 overflow-auto scrollbar-thin text-[11px] bg-[#171721] text-[#ededf3] rounded-md p-3 leading-relaxed">
                {rawText}
              </pre>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ShopRankingTable({ rows }: { rows: ShopRankRow[] }) {
  return (
    <div className="glass-panel p-5 border-t-2 border-t-[#5266eb]">
      <div className="flex items-center gap-2 mb-3">
        <Store strokeWidth={1.75} className="w-4 h-4 text-[#ededf3]" />
        <div>
          <h3 className="text-sm font-bold font-display text-[#ededf3] leading-tight">Xếp hạng shop</h3>
          <p className="text-[12px] text-[#c3c3cc] leading-tight mt-0.5">Doanh số · chi phí ads · lãi gộp theo từng shop</p>
        </div>
        <span className="ml-auto text-[12px] font-semibold text-[#c3c3cc] bg-[#272735] border border-white/10 px-2 py-0.5 rounded-full">{rows.length}</span>
      </div>
      <div className="hidden md:block overflow-x-auto max-h-[440px] overflow-y-auto scrollbar-thin -mx-1 px-1">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-[#1e1e2a] z-10">
            <tr className="border-b border-white/10 text-[11px] text-[#70707d]">
              <th className="py-2 pr-2 font-semibold">#</th>
              <th className="py-2 pr-2 font-semibold">Shop</th>
              <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Doanh số</th>
              <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Ads</th>
              <th className="py-2 px-2 font-semibold text-right whitespace-nowrap">Lãi gộp</th>
              <th className="py-2 pl-2 font-semibold">Sàn / QL</th>
            </tr>
          </thead>
          <tbody className="text-sm">
            {rows.map((s, idx) => (
              <tr key={s.shopName + idx} className="border-b border-white/10 hover:bg-[#272735]">
                <td className="py-2 pr-2 text-[#70707d] font-semibold">{idx + 1}</td>
                <td className="py-2 pr-2 font-semibold text-[#ededf3] text-[13px]">{s.shopName || '—'}</td>
                <td className="py-2 px-2 text-right font-semibold text-[#ededf3] whitespace-nowrap">{vndShort(s.sales)}</td>
                <td className="py-2 px-2 text-right text-rose-400 whitespace-nowrap">{vndShort(s.adsCost)}</td>
                <td className="py-2 px-2 text-right text-emerald-400 whitespace-nowrap">{vndShort(s.grossProfit)}</td>
                <td className="py-2 pl-2 text-[12px] text-[#70707d]">{[s.platform, s.manager].filter(Boolean).join(' · ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ── Mobile: thẻ xếp dọc ────────────────────────── */}
      <div className="md:hidden space-y-2.5 max-h-[460px] overflow-y-auto scrollbar-thin -mx-1 px-1">
        {rows.length === 0 ? (
          <div className="py-8 text-center text-sm text-[#70707d]">Chưa có dữ liệu xếp hạng shop.</div>
        ) : rows.map((s, idx) => (
          <div key={s.shopName + idx} className="border border-white/10 rounded-lg p-3 bg-[#1e1e2a] active:bg-[#272735]">
            <div className="flex items-center gap-2 mb-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-[#272735] border border-white/10 text-[#70707d] text-[12px] font-bold flex items-center justify-center">{idx + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-[#ededf3] text-[13px] truncate">{s.shopName || '—'}</div>
                <div className="text-[11px] text-[#70707d] truncate">{[s.platform, s.manager].filter(Boolean).join(' · ') || '—'}</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[9px] text-[#70707d] leading-tight">Doanh số</div>
                <div className="text-[13px] font-bold text-[#ededf3] leading-tight mt-0.5">{vndShort(s.sales)}</div>
              </div>
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[9px] text-[#70707d] leading-tight">Ads</div>
                <div className="text-[13px] font-bold text-rose-400 leading-tight mt-0.5">{vndShort(s.adsCost)}</div>
              </div>
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[9px] text-[#70707d] leading-tight">Lãi gộp</div>
                <div className="text-[13px] font-bold text-emerald-400 leading-tight mt-0.5">{vndShort(s.grossProfit)}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="glass-panel p-4">
      <div className="text-[12px] font-semibold text-[#c3c3cc] leading-tight">{label}</div>
      <div className="text-xl font-bold font-display text-[#ededf3] mt-2 tracking-tightish">{value}</div>
    </div>
  );
}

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
