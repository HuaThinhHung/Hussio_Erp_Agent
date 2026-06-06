'use client';

import { useState, useEffect } from 'react';
import {
  Sparkles, RefreshCw, ShoppingCart, PackageX, BarChart3, AlertTriangle,
  CheckSquare, TrendingUp, TrendingDown, Minus, Clock, AlertCircle,
  ChevronRight, Zap, Target, Package,
} from 'lucide-react';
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
  critical:  { label: '🔴 Khẩn cấp',  cls: 'bg-red-100 text-red-800 border-red-200' },
  attention: { label: '🟡 Cần chú ý', cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  stable:    { label: '🟢 Ổn định',   cls: 'bg-green-100 text-green-800 border-green-200' },
};
const CHANNEL_META = {
  good:    { icon: <TrendingUp  strokeWidth={1.75} className="w-3.5 h-3.5 text-green-600" />, cls: 'text-green-700 bg-green-50 border-green-200' },
  average: { icon: <Minus       strokeWidth={1.75} className="w-3.5 h-3.5 text-amber-600" />, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
  weak:    { icon: <TrendingDown strokeWidth={1.75} className="w-3.5 h-3.5 text-red-600" />, cls: 'text-red-700 bg-red-50 border-red-200' },
};
const RISK_META = {
  high:   { cls: 'bg-red-50 border-red-200',    dot: 'bg-red-500',    label: 'Cao' },
  medium: { cls: 'bg-amber-50 border-amber-200', dot: 'bg-amber-500',  label: 'TB' },
  low:    { cls: 'bg-navy-50 border-line',       dot: 'bg-navy-300',   label: 'Thấp' },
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
        flash('Đã tạo báo cáo chiến lược mới!');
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
              <Sparkles strokeWidth={1.75} className="w-5 h-5 text-navy-600" />
              <h2 className="text-base font-bold text-navy-800 font-display">Chiến Lược AI — HUSSIO</h2>
              {urgencyMeta && (
                <span className={cn('text-[11px] font-bold px-2 py-0.5 rounded-full border', urgencyMeta.cls)}>
                  {urgencyMeta.label}
                </span>
              )}
            </div>
            <p className="text-[12px] text-navy-500">
              {report
                ? `Cập nhật lúc ${new Date(report.generatedAt).toLocaleString('vi-VN')} · Kỳ: ${report.period}`
                : 'Chưa có báo cáo chiến lược. Bấm "Tạo chiến lược" để phân tích dữ liệu thực tế.'}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            {report && (
              <button
                onClick={() => onAskAI('Dựa trên chiến lược đã phân tích, hãy cho tôi biết 3 việc quan trọng nhất cần làm ngay hôm nay và cách thực hiện chi tiết.')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-line text-navy-700 hover:bg-cream transition-colors"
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
                  ? 'bg-navy-300 text-white cursor-not-allowed'
                  : 'bg-navy-800 hover:bg-navy-700 text-white',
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
          <div className="mt-3 text-xs font-medium text-white bg-green-600 px-3 py-2 rounded-md w-fit">{toast}</div>
        )}
        {error && (
          <div className="mt-3 text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-md">{error}</div>
        )}
      </div>

      {/* Loading state */}
      {loading && (
        <div className="glass-panel p-8 text-center text-navy-500 text-sm animate-pulse">Đang tải...</div>
      )}

      {/* Empty state */}
      {!loading && !report && !generating && (
        <div className="glass-panel p-10 text-center space-y-3">
          <Sparkles strokeWidth={1.5} className="w-10 h-10 text-navy-300 mx-auto" />
          <p className="text-navy-600 font-medium">Chưa có báo cáo chiến lược</p>
          <p className="text-[13px] text-navy-400 max-w-sm mx-auto">
            Bấm <strong>"Tạo chiến lược"</strong> ở trên — AI sẽ đọc dữ liệu kho + doanh thu + P&L thực tế và sinh kế hoạch hành động cụ thể.
          </p>
        </div>
      )}

      {/* Generating skeleton */}
      {generating && (
        <div className="glass-panel p-8 text-center space-y-3 animate-pulse">
          <Sparkles strokeWidth={1.5} className="w-8 h-8 text-navy-400 mx-auto" />
          <p className="text-navy-700 font-semibold">AI đang phân tích dữ liệu...</p>
          <p className="text-[12px] text-navy-400">Đọc kho · Đọc doanh thu · Tính P&L · Sinh chiến lược (10-30 giây)</p>
          <div className="flex justify-center gap-1 pt-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="w-2 h-2 bg-navy-400 rounded-full animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
            ))}
          </div>
        </div>
      )}

      {report && !generating && (
        <>
          {/* ── 1. Tổng quan ──────────────────────────────── */}
          <section className="glass-panel p-5 space-y-3">
            <SectionHeader icon={<Target />} title="Tổng Quan Tình Hình" />
            <p className="text-sm text-charcoal leading-relaxed whitespace-pre-line">{report.overview}</p>
            {report.highlights?.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {report.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] text-navy-700">
                    <ChevronRight strokeWidth={2} className="w-3.5 h-3.5 text-navy-400 shrink-0 mt-0.5" />
                    {h}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* ── 2. Việc cần làm tuần này ───────────────────── */}
          {report.weeklyActions?.length > 0 && (
            <section className="glass-panel p-5 space-y-3">
              <SectionHeader icon={<CheckSquare />} title="Ưu Tiên Hành Động Tuần Này" />
              <div className="space-y-2">
                {report.weeklyActions.sort((a, b) => a.priority - b.priority).map((a, i) => (
                  <div key={i} className="flex gap-3 p-3 rounded-md border border-line bg-cream/40 hover:bg-cream transition-colors">
                    <div className={cn(
                      'w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5',
                      i === 0 ? 'bg-navy-800 text-white' : i === 1 ? 'bg-navy-600 text-white' : 'bg-navy-100 text-navy-600',
                    )}>
                      {a.priority}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-navy-800">{a.action}</p>
                      <p className="text-[12px] text-navy-500 mt-0.5">{a.why}</p>
                    </div>
                    <div className="shrink-0 text-right hidden sm:block">
                      <span className="text-[11px] text-green-700 bg-green-50 border border-green-200 px-2 py-0.5 rounded-full font-medium">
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
            <SectionHeader icon={<ShoppingCart />} title="Chiến Lược Nhập Hàng" />
            {report.purchasing.summary && (
              <p className="text-[13px] text-navy-600 italic">{report.purchasing.summary}</p>
            )}

            {report.purchasing.urgent?.length > 0 && (
              <div>
                <h4 className="text-[12px] font-bold text-red-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-500" /> Nhập Gấp ({report.purchasing.urgent.length} mã)
                </h4>
                <PurchaseTable items={report.purchasing.urgent} urgent />
              </div>
            )}

            {report.purchasing.recommend?.length > 0 && (
              <div>
                <h4 className="text-[12px] font-bold text-emerald-700 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" /> Nên Nhập ({report.purchasing.recommend.length} mã)
                </h4>
                <PurchaseTable items={report.purchasing.recommend} />
              </div>
            )}
          </section>

          {/* ── 4. Chiến lược xả hàng ───────────────────────── */}
          {report.liquidation?.items?.length > 0 && (
            <section className="glass-panel p-5 space-y-3">
              <SectionHeader icon={<PackageX />} title="Chiến Lược Xả Hàng / Giải Phóng Vốn" />
              {report.liquidation.summary && (
                <p className="text-[13px] text-navy-600 italic">{report.liquidation.summary}</p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-[11px] text-navy-500 uppercase tracking-wide">
                      <th className="py-2 pr-3 font-semibold">Mã / Màu</th>
                      <th className="py-2 px-3 font-semibold text-right">Tồn</th>
                      <th className="py-2 px-3 font-semibold text-right">Vốn đọng</th>
                      <th className="py-2 px-3 font-semibold text-right">Tuổi kho</th>
                      <th className="py-2 px-3 font-semibold">Cách xả</th>
                      <th className="py-2 pl-3 font-semibold">Lý do</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.liquidation.items.map((item, i) => (
                      <tr key={i} className="border-b border-line/60 hover:bg-cream/40 transition-colors">
                        <td className="py-2.5 pr-3">
                          <p className="font-semibold text-navy-800">{item.productCode}</p>
                          <p className="text-[11px] text-navy-400">{item.productName}</p>
                          {item.color && <p className="text-[11px] text-navy-400">{item.color}</p>}
                        </td>
                        <td className="py-2.5 px-3 text-right text-navy-700">{item.currentQty.toLocaleString('vi-VN')}</td>
                        <td className="py-2.5 px-3 text-right font-semibold text-amber-700">{vnd(item.stockValue)}</td>
                        <td className="py-2.5 px-3 text-right">
                          <span className={cn(
                            'text-[11px] font-bold px-1.5 py-0.5 rounded',
                            item.ageDays >= 90 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700',
                          )}>
                            {item.ageDays} ngày
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[12px] font-medium text-navy-700 bg-navy-50 px-2 py-0.5 rounded-full border border-line">
                            {item.method}
                          </span>
                        </td>
                        <td className="py-2.5 pl-3 text-[12px] text-navy-500 max-w-[200px]">{item.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* ── 5. Chiến lược kênh bán ───────────────────────── */}
          <section className="glass-panel p-5 space-y-3">
            <SectionHeader icon={<BarChart3 />} title="Chiến Lược Kênh Bán Hàng" />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(Object.entries(report.channels) as [string, StrategyChannelItem][]).map(([key, ch]) => {
                if (!ch) return null;
                const meta = CHANNEL_META[ch.status] ?? CHANNEL_META.average;
                return (
                  <div key={key} className="border border-line rounded-md p-4 space-y-2.5 bg-cream/20">
                    <div className="flex items-center justify-between">
                      <h4 className="text-[13px] font-bold text-navy-800">{CHANNEL_LABELS[key] ?? key}</h4>
                      <span className={cn('inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border', meta.cls)}>
                        {meta.icon} {ch.status === 'good' ? 'Tốt' : ch.status === 'average' ? 'Trung bình' : 'Yếu'}
                      </span>
                    </div>
                    <div className="flex gap-4 text-[12px] text-navy-600">
                      {ch.revenue > 0 && <span>DT: <strong className="text-navy-800">{vnd(ch.revenue)}</strong></span>}
                      {ch.pct > 0    && <span>Tỷ lệ: <strong className="text-navy-800">{ch.pct}%</strong></span>}
                      {ch.margin != null && ch.margin !== 0 && <span>Biên: <strong className="text-navy-800">{ch.margin}%</strong></span>}
                    </div>
                    <ul className="space-y-1">
                      {ch.actions?.map((act, i) => (
                        <li key={i} className="text-[12px] text-navy-600 flex items-start gap-1.5">
                          <span className="text-navy-400 shrink-0 mt-0.5">→</span> {act}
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
              <SectionHeader icon={<AlertTriangle />} title="Rủi Ro & Cảnh Báo" />
              <div className="space-y-2">
                {report.risks.map((r, i) => {
                  const meta = RISK_META[r.severity] ?? RISK_META.low;
                  return (
                    <div key={i} className={cn('flex gap-3 p-3 rounded-md border', meta.cls)}>
                      <AlertCircle strokeWidth={1.75} className="w-4 h-4 shrink-0 mt-0.5 text-navy-500" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <p className="text-[13px] font-semibold text-navy-800">{r.title}</p>
                          <span className={cn('w-2 h-2 rounded-full shrink-0', meta.dot)} />
                          <span className="text-[10px] font-bold text-navy-500 uppercase">{meta.label}</span>
                        </div>
                        <p className="text-[12px] text-navy-600">{r.description}</p>
                        <p className="text-[12px] text-navy-500 mt-1"><strong>Xử lý:</strong> {r.mitigation}</p>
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
    <div className="flex items-center gap-2 pb-1 border-b border-line">
      <span className="text-navy-600 [&>svg]:w-4 [&>svg]:h-4 [&>svg]:stroke-[1.75]">{icon}</span>
      <h3 className="text-sm font-bold text-navy-800 font-display">{title}</h3>
    </div>
  );
}

function PurchaseTable({ items, urgent }: { items: StrategyPurchaseItem[]; urgent?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-line text-[11px] text-navy-500 uppercase tracking-wide">
            <th className="py-2 pr-3 font-semibold">Mã / Màu / Size</th>
            <th className="py-2 px-3 font-semibold text-right">Còn lại</th>
            <th className="py-2 px-3 font-semibold text-right">Tồn</th>
            <th className="py-2 px-3 font-semibold text-right">Gợi ý nhập</th>
            <th className="py-2 pl-3 font-semibold">Lý do</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={i} className={cn('border-b border-line/60 hover:bg-cream/40 transition-colors', urgent && i === 0 && 'bg-red-50/50')}>
              <td className="py-2.5 pr-3">
                <p className="font-semibold text-navy-800">{item.productCode}</p>
                <p className="text-[11px] text-navy-400">{[item.color, item.size].filter(Boolean).join(' / ')}</p>
              </td>
              <td className="py-2.5 px-3 text-right">
                <span className={cn(
                  'text-[12px] font-bold px-1.5 py-0.5 rounded',
                  item.daysLeft <= 7 ? 'bg-red-100 text-red-700' : item.daysLeft <= 14 ? 'bg-amber-100 text-amber-700' : 'bg-navy-50 text-navy-600',
                )}>
                  {item.daysLeft} ngày
                </span>
              </td>
              <td className="py-2.5 px-3 text-right text-navy-600">{item.currentQty.toLocaleString('vi-VN')}</td>
              <td className="py-2.5 px-3 text-right">
                <span className="font-bold text-emerald-700">{item.suggestedQty.toLocaleString('vi-VN')} cái</span>
              </td>
              <td className="py-2.5 pl-3 text-[12px] text-navy-500 max-w-[200px]">{item.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
