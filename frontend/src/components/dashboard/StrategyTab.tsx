'use client';

import { useState, useEffect } from 'react';
import {
  Sparkles, RefreshCw, ShoppingCart, PackageX, BarChart3, AlertTriangle,
  CheckSquare, TrendingUp, TrendingDown, Minus, Clock, AlertCircle,
  ChevronRight, Zap, Target, Package,
} from '@/components/ui/icons';
import {
  getStrategyReport, generateStrategyReport,
  StrategyReport, StrategyPurchaseItem, StrategyLiquidationItem,
  StrategyChannelItem, StrategyRisk,
} from '@/lib/api';
import { cn } from '@/lib/utils';

const vnd = (n: number) => {
  if (!n) return '0 đ';
  if (n >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + ' tỷ đ';
  if (n >= 1e6) return Math.round(n / 1e6).toLocaleString('vi-VN') + ' tr đ';
  return n.toLocaleString('vi-VN') + ' đ';
};

const URGENCY_META = {
  critical:  { label: 'Khẩn cấp',  dot: 'bg-rose-500',    cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30' },
  attention: { label: 'Cần chú ý', dot: 'bg-amber-500',   cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30' },
  stable:    { label: 'Ổn định',   dot: 'bg-emerald-500', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
};
const CHANNEL_META = {
  good:    { icon: <TrendingUp  strokeWidth={1.75} className="w-3.5 h-3.5 text-emerald-400" />, dot: 'bg-emerald-500', cls: 'text-emerald-400 bg-emerald-500/15 border-emerald-500/30' },
  average: { icon: <Minus       strokeWidth={1.75} className="w-3.5 h-3.5 text-amber-400" />,   dot: 'bg-amber-500',   cls: 'text-amber-400 bg-amber-500/15 border-amber-500/30' },
  weak:    { icon: <TrendingDown strokeWidth={1.75} className="w-3.5 h-3.5 text-rose-400" />,    dot: 'bg-rose-500',    cls: 'text-rose-400 bg-rose-500/15 border-rose-500/30' },
};
const RISK_META = {
  high:   { cls: 'bg-rose-500/15 border-rose-500/30',   dot: 'bg-rose-500',   label: 'Cao' },
  medium: { cls: 'bg-amber-500/15 border-amber-500/30', dot: 'bg-amber-500',  label: 'TB' },
  low:    { cls: 'bg-[#272735] border-white/10',       dot: 'bg-[#70707d]',   label: 'Thấp' },
};

const CHANNEL_LABELS: Record<string, string> = {
  facebook: 'Facebook', shopee: 'Shopee', tiktok: 'TikTok', web: 'Website',
};

export default function StrategyTab({ onAskAI }: { onAskAI: (p: string) => void }) {
  const [report, setReport]   = useState<StrategyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [toast, setToast]     = useState('');

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 6000); };

  const load = async () => {
    setLoading(true);
    const res = await getStrategyReport();
    if (res?.success && res.data) setReport(res.data);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const generate = async () => {
    setGenerating(true); setError(null);
    try {
      const res = await generateStrategyReport();
      if (res?.success && res.data) {
        setReport(res.data);
        flash('Đã tạo báo cáo chiến lược mới.');
      } else {
        setError('Không tạo được báo cáo. Kiểm tra Claude API key.');
      }
    } catch (e) {
      const raw = (e as Error).message || '';
      // Trích thông báo thân thiện theo từng provider
      const friendly =
        raw.includes('GEMINI_API_KEY')
          ? 'Chưa cấu hình GEMINI_API_KEY. Lấy key MIỄN PHÍ tại aistudio.google.com → backend/.env.'
        : /quota|RESOURCE_EXHAUSTED|rate/i.test(raw)
          ? 'Gemini đã hết lượt miễn phí trong phút/ngày này — đợi chút rồi thử lại.'
        : raw.includes('credit balance')
          ? 'Claude API hết credit — vào console.anthropic.com → Billing, hoặc đổi AI_PROVIDER=gemini.'
        : raw.includes('API key') || raw.includes('API_KEY_INVALID')
          ? 'API key chưa đúng — kiểm tra lại trong backend/.env.'
        : raw.length > 140 ? raw.slice(0, 140) + '…' : raw;
      setError(friendly);
    } finally {
      setGenerating(false);
    }
  };

  // ── Render ──────────────────────────────────────────────

  const urgencyMeta = report ? (URGENCY_META[report.urgency] ?? URGENCY_META.stable) : null;

  return (
    <div className="space-y-5 max-w-5xl">

      {/* ── Header + Generate button ───────────────────── */}
      <div className="glass-panel p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles strokeWidth={1.75} className="w-5 h-5 text-[#c3c3cc]" />
              <h2 className="text-base font-bold text-[#ededf3] font-display">Chiến lược AI — HUSSIO</h2>
              {urgencyMeta && (
                <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full border', urgencyMeta.cls)}>
                  <span className={cn('w-1.5 h-1.5 rounded-full', urgencyMeta.dot)} />
                  {urgencyMeta.label}
                </span>
              )}
            </div>
            <p className="text-[12px] text-[#c3c3cc]">
              {report
                ? `Cập nhật lúc ${new Date(report.generatedAt).toLocaleString('vi-VN')} · Kỳ: ${report.period}`
                : 'Chưa có báo cáo chiến lược. Bấm "Tạo chiến lược" để phân tích dữ liệu thực tế.'}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            {report && (
              <button
                onClick={() => onAskAI('Dựa trên chiến lược đã phân tích, hãy cho tôi biết 3 việc quan trọng nhất cần làm ngay hôm nay và cách thực hiện chi tiết.')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-transparent border border-white/15 text-[#ededf3] hover:bg-[#272735] transition-colors"
              >
                <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> Hỏi AI thêm
              </button>
            )}
            <button
              onClick={generate}
              disabled={generating}
              className={cn(
                'flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-all',
                generating
                  ? 'bg-[#272735] text-white cursor-not-allowed'
                  : 'bg-[#5266eb] hover:brightness-110 text-white',
              )}
            >
              {generating
                ? <><RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5 animate-spin" /> Đang phân tích...</>
                : <><Zap strokeWidth={1.75} className="w-3.5 h-3.5" /> {report ? 'Tạo lại' : 'Tạo chiến lược'}</>
              }
            </button>
          </div>
        </div>
        {toast && (
          <div role="status" aria-live="polite" className="mt-3 text-xs font-medium text-white bg-emerald-600 px-3 py-2 rounded-md w-fit">{toast}</div>
        )}
        {error && (
          <div role="status" aria-live="polite" className="mt-3 text-xs font-medium text-rose-400 bg-rose-500/15 border border-rose-500/30 px-3 py-2 rounded-md">{error}</div>
        )}
      </div>

      {/* Loading state */}
      {loading && (
        <div className="space-y-4">
          <div className="skeleton h-28 rounded-xl" />
          <div className="space-y-2">
            <div className="skeleton h-4 w-3/4 rounded" />
            <div className="skeleton h-4 w-2/3 rounded" />
            <div className="skeleton h-4 w-1/2 rounded" />
          </div>
          <div className="skeleton h-48 rounded-xl" />
        </div>
      )}

      {/* Empty state */}
      {!loading && !report && !generating && (
        <div className="glass-panel p-10 text-center space-y-3">
          <Sparkles strokeWidth={1.5} className="w-10 h-10 text-[#70707d] mx-auto" />
          <p className="text-[#c3c3cc] font-medium">Chưa có báo cáo chiến lược</p>
          <p className="text-[13px] text-[#70707d] max-w-sm mx-auto">
            Bấm <strong>"Tạo chiến lược"</strong> ở trên — AI sẽ đọc dữ liệu kho + doanh thu + P&L thực tế và sinh kế hoạch hành động cụ thể.
          </p>
        </div>
      )}

      {/* Generating skeleton */}
      {generating && (
        <div className="glass-panel p-8 text-center space-y-3 animate-pulse">
          <Sparkles strokeWidth={1.5} className="w-8 h-8 text-[#70707d] mx-auto" />
          <p className="text-[#ededf3] font-semibold">AI đang phân tích dữ liệu...</p>
          <p className="text-[12px] text-[#70707d]">Đọc kho · Đọc doanh thu · Tính P&L · Sinh chiến lược (10-30 giây)</p>
          <div className="flex justify-center gap-1 pt-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-2 h-2 bg-[#70707d] rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
      )}

      {report && !generating && (
        <>
          {/* ── 1. Tổng quan ──────────────────────────────── */}
          <section className="glass-panel p-5 space-y-3">
            <SectionHeader icon={<Target />} title="Tổng quan tình hình" />
            <p className="text-sm text-[#ededf3] leading-relaxed whitespace-pre-line">{report.overview}</p>
            {report.highlights?.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {report.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] text-[#ededf3]">
                    <ChevronRight strokeWidth={2} className="w-3.5 h-3.5 text-[#70707d] shrink-0 mt-0.5" />
                    {h}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ── 2. Việc cần làm tuần này ───────────────────── */}
          {report.weeklyActions?.length > 0 && (
            <section className="glass-panel p-5 space-y-3">
              <SectionHeader icon={<CheckSquare />} title="Ưu tiên hành động tuần này" />
              <div className="space-y-2">
                {report.weeklyActions.sort((a, b) => a.priority - b.priority).map((a, i) => (
                  <div key={i} className="flex gap-3 p-3 rounded-md border border-white/10 bg-[#272735] hover:bg-[#272735] transition-colors">
                    <div className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5',
                      i === 0 ? 'bg-[#5266eb] text-white' : i === 1 ? 'bg-[#5266eb] text-white' : 'bg-[#272735] text-[#c3c3cc]',
                    )}>
                      {a.priority}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-[#ededf3]">{a.action}</p>
                      <p className="text-[12px] text-[#c3c3cc] mt-0.5">{a.why}</p>
                    </div>
                    <div className="shrink-0 text-right hidden sm:block">
                      <span className="text-[11px] text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full font-medium">
                        {a.impact}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── 3. Chiến lược nhập hàng ─────────────────────── */}
          <section className="glass-panel p-5 space-y-4">
            <SectionHeader icon={<ShoppingCart />} title="Chiến lược nhập hàng" />
            {report.purchasing.summary && (
              <p className="text-[13px] text-[#c3c3cc] italic">{report.purchasing.summary}</p>
            )}

            {report.purchasing.urgent?.length > 0 && (
              <div>
                <h4 className="text-[12px] font-bold text-rose-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Nhập gấp ({report.purchasing.urgent.length} mã)
                </h4>
                <PurchaseTable items={report.purchasing.urgent} urgent />
              </div>
            )}

            {report.purchasing.recommend?.length > 0 && (
              <div>
                <h4 className="text-[12px] font-bold text-emerald-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Nên nhập ({report.purchasing.recommend.length} mã)
                </h4>
                <PurchaseTable items={report.purchasing.recommend} />
              </div>
            )}
          </section>

          {/* ── 4. Chiến lược xả hàng ───────────────────────── */}
          {report.liquidation?.items?.length > 0 && (
            <section className="glass-panel p-5 space-y-3">
              <SectionHeader icon={<PackageX />} title="Chiến lược xả hàng / giải phóng vốn" />
              {report.liquidation.summary && (
                <p className="text-[13px] text-[#c3c3cc] italic">{report.liquidation.summary}</p>
              )}
              <div className="hidden md:block overflow-x-auto scrollbar-thin">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] text-[#c3c3cc] uppercase tracking-wide">
                      <th className="py-2 pr-3 font-semibold">Mã / màu</th>
                      <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Tồn</th>
                      <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Vốn đọng</th>
                      <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Tuổi kho</th>
                      <th className="py-2 px-3 font-semibold">Cách xả</th>
                      <th className="py-2 pl-3 font-semibold">Lý do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.liquidation.items.map((item, i) => (
                      <tr key={i} className="border-b border-white/10 hover:bg-[#272735] transition-colors">
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-[#ededf3]">{item.productCode}</p>
                          <p className="text-[11px] text-[#70707d]">{item.productName}</p>
                          {item.color && <p className="text-[11px] text-[#70707d]">{item.color}</p>}
                        </td>
                        <td className="py-2.5 px-3 text-right text-[#ededf3] whitespace-nowrap">{item.currentQty.toLocaleString('vi-VN')}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-amber-400 whitespace-nowrap">{vnd(item.stockValue)}</td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <span className={cn(
                            'text-[11px] font-bold px-1.5 py-0.5 rounded',
                            item.ageDays >= 90 ? 'bg-rose-500/15 text-rose-400' : 'bg-amber-500/15 text-amber-400',
                          )}>
                            {item.ageDays} ngày
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[12px] font-medium text-[#ededf3] bg-[#272735] px-2 py-0.5 rounded-full border border-white/10">
                            {item.method}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-[12px] text-[#c3c3cc] max-w-[200px]">{item.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: thẻ xếp dọc */}
              <div className="md:hidden space-y-2.5 max-h-[460px] overflow-y-auto scrollbar-thin -mx-1 px-1">
                {report.liquidation.items.map((item, i) => (
                  <div key={i} className="border border-white/10 rounded-lg p-3 bg-[#1e1e2a] active:bg-[#272735]">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#ededf3] text-[13px] truncate">{item.productCode}</p>
                        <p className="text-[11px] text-[#70707d] truncate">{[item.productName, item.color].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="text-[12px] font-medium text-[#ededf3] bg-[#272735] px-2 py-0.5 rounded-full border border-white/10 shrink-0">
                        {item.method}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 mb-2">
                      <div className="bg-[#272735] rounded-md py-1.5 px-1">
                        <div className="text-[10px] text-[#c3c3cc] leading-tight">Tồn</div>
                        <div className="text-[13px] font-bold leading-tight mt-0.5 text-[#ededf3]">{item.currentQty.toLocaleString('vi-VN')}</div>
                      </div>
                      <div className="bg-[#272735] rounded-md py-1.5 px-1">
                        <div className="text-[10px] text-[#c3c3cc] leading-tight">Vốn đọng</div>
                        <div className="text-[13px] font-bold leading-tight mt-0.5 text-amber-400">{vnd(item.stockValue)}</div>
                      </div>
                      <div className="bg-[#272735] rounded-md py-1.5 px-1">
                        <div className="text-[10px] text-[#c3c3cc] leading-tight">Tuổi kho</div>
                        <div className={cn('text-[13px] font-bold leading-tight mt-0.5', item.ageDays >= 90 ? 'text-rose-400' : 'text-amber-400')}>{item.ageDays} ngày</div>
                      </div>
                    </div>
                    <p className="text-[12px] text-[#c3c3cc] leading-snug">{item.reason}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── 5. Chiến lược kênh bán ───────────────────────── */}
          <section className="glass-panel p-5 space-y-3">
            <SectionHeader icon={<BarChart3 />} title="Chiến lược kênh bán hàng" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(Object.entries(report.channels) as [string, StrategyChannelItem][]).map(([key, ch]) => {
                if (!ch) return null;
                const meta = CHANNEL_META[ch.status] ?? CHANNEL_META.average;
                return (
                  <div key={key} className="border border-white/10 rounded-md p-4 space-y-2.5 bg-[#272735]">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[13px] font-bold text-[#ededf3]">{CHANNEL_LABELS[key] ?? key}</h4>
                      <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-bold px-2 py-0.5 rounded-full border', meta.cls)}>
                        <span className={cn('w-1.5 h-1.5 rounded-full', meta.dot)} /> {ch.status === 'good' ? 'Tốt' : ch.status === 'average' ? 'Trung bình' : 'Yếu'}
                      </span>
                    </div>
                    <div className="flex gap-4 text-[12px] text-[#c3c3cc]">
                      {ch.revenue > 0 && <span>DT: <strong className="text-[#ededf3]">{vnd(ch.revenue)}</strong></span>}
                      {ch.pct > 0    && <span>Tỷ lệ: <strong className="text-[#ededf3]">{ch.pct}%</strong></span>}
                      {ch.margin != null && ch.margin !== 0 && <span>Biên: <strong className="text-[#ededf3]">{ch.margin}%</strong></span>}
                    </div>
                    <ul className="space-y-1">
                      {ch.actions?.map((act, i) => (
                        <li key={i} className="text-[12px] text-[#c3c3cc] flex items-start gap-1.5">
                          <span className="text-[#70707d] shrink-0 mt-0.5">→</span> {act}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── 6. Rủi ro & Cảnh báo ─────────────────────────── */}
          {report.risks?.length > 0 && (
            <section className="glass-panel p-5 space-y-3">
              <SectionHeader icon={<AlertTriangle />} title="Rủi ro & cảnh báo" />
              <div className="space-y-2">
                {report.risks.map((r, i) => {
                  const meta = RISK_META[r.severity] ?? RISK_META.low;
                  return (
                    <div key={i} className={cn('flex gap-3 p-3 rounded-md border', meta.cls)}>
                      <AlertCircle strokeWidth={1.75} className="w-4 h-4 shrink-0 mt-0.5 text-[#c3c3cc]" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="text-[13px] font-semibold text-[#ededf3]">{r.title}</p>
                          <span className={cn('w-2 h-2 rounded-full shrink-0', meta.dot)} />
                          <span className="text-[10px] font-bold text-[#c3c3cc] uppercase">{meta.label}</span>
                        </div>
                        <p className="text-[12px] text-[#c3c3cc]">{r.description}</p>
                        <p className="text-[12px] text-[#c3c3cc] mt-1"><strong>Xử lý:</strong> {r.mitigation}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────

function SectionHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-2 pb-1 border-b border-white/10">
      <span className="text-[#c3c3cc] [&>svg]:w-4 [&>svg]:h-4 [&>svg]:stroke-[1.75]">{icon}</span>
      <h3 className="text-sm font-bold text-[#ededf3] font-display">{title}</h3>
    </div>
  );
}

function PurchaseTable({ items, urgent }: { items: StrategyPurchaseItem[]; urgent?: boolean }) {
  return (
    <>
      <div className="hidden md:block overflow-x-auto scrollbar-thin">
        <table className="w-full text-left border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-white/10 text-[11px] text-[#c3c3cc] uppercase tracking-wide">
              <th className="py-2 pr-3 font-semibold">Mã / màu / size</th>
              <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Còn lại</th>
              <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Tồn</th>
              <th className="py-2 px-3 font-semibold text-right whitespace-nowrap">Gợi ý nhập</th>
              <th className="py-2 pl-3 font-semibold">Lý do</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i} className={cn('border-b border-white/10 hover:bg-[#272735] transition-colors', urgent && i === 0 && 'bg-rose-500/15')}>
                <td className="py-2.5 pr-3">
                  <p className="font-semibold text-[#ededf3]">{item.productCode}</p>
                  <p className="text-[11px] text-[#70707d]">{[item.color, item.size].filter(Boolean).join(' / ')}</p>
                </td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <span className={cn(
                    'text-[12px] font-bold px-1.5 py-0.5 rounded',
                    item.daysLeft <= 7 ? 'bg-rose-500/15 text-rose-400' : item.daysLeft <= 14 ? 'bg-amber-500/15 text-amber-400' : 'bg-[#272735] text-[#c3c3cc]',
                  )}>
                    {item.daysLeft} ngày
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right text-[#c3c3cc] whitespace-nowrap">{item.currentQty.toLocaleString('vi-VN')}</td>
                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                  <span className="font-bold text-emerald-400">{item.suggestedQty.toLocaleString('vi-VN')} cái</span>
                </td>
                <td className="py-2.5 pl-3 text-[12px] text-[#c3c3cc] max-w-[200px]">{item.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile: thẻ xếp dọc */}
      <div className="md:hidden space-y-2.5">
        {items.map((item, i) => (
          <div key={i} className={cn('border border-white/10 rounded-lg p-3 bg-[#1e1e2a] active:bg-[#272735]', urgent && i === 0 && 'bg-rose-500/15')}>
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="min-w-0">
                <p className="font-semibold text-[#ededf3] text-[13px] truncate">{item.productCode}</p>
                <p className="text-[11px] text-[#70707d] truncate">{[item.color, item.size].filter(Boolean).join(' / ')}</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[10px] text-[#c3c3cc] leading-tight">Còn lại</div>
                <div className={cn('text-[13px] font-bold leading-tight mt-0.5', item.daysLeft <= 7 ? 'text-rose-400' : item.daysLeft <= 14 ? 'text-amber-400' : 'text-[#ededf3]')}>{item.daysLeft} ngày</div>
              </div>
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[10px] text-[#c3c3cc] leading-tight">Tồn</div>
                <div className="text-[13px] font-bold leading-tight mt-0.5 text-[#ededf3]">{item.currentQty.toLocaleString('vi-VN')}</div>
              </div>
              <div className="bg-[#272735] rounded-md py-1.5 px-1">
                <div className="text-[10px] text-[#c3c3cc] leading-tight">Gợi ý nhập</div>
                <div className="text-[13px] font-bold leading-tight mt-0.5 text-emerald-400">{item.suggestedQty.toLocaleString('vi-VN')} cái</div>
              </div>
            </div>
            <p className="text-[12px] text-[#c3c3cc] leading-snug">{item.reason}</p>
          </div>
        ))}
      </div>
    </>
  );
}
