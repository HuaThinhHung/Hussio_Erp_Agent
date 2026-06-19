'use client';

import { useState, useEffect } from 'react';
import {
  BrainCircuit, Sparkles, RotateCw, AlertTriangle, CheckCircle2, TrendingUp, Eye, Activity,
} from '@/components/ui/icons';
import {
  getBrain, generateBrain, getAnomalies, BrainReport, Anomaly,
} from '@/lib/api';
import DataHealthCard from './DataHealthCard';
import { cn } from '@/lib/utils';

interface AiBrainTabProps {
  onAskAI: (prompt: string) => void;
}

const HEALTH_META: Record<BrainReport['health'], { label: string; cls: string; dot: string }> = {
  critical:  { label: 'NGUY CẤP',   cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',       dot: 'bg-rose-500' },
  attention: { label: 'CẦN CHÚ Ý',  cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30',    dot: 'bg-amber-500' },
  stable:    { label: 'ỔN ĐỊNH',    cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', dot: 'bg-emerald-500' },
};
const SEV_META: Record<Anomaly['severity'], { cls: string; dot: string }> = {
  high:   { cls: 'border-l-rose-400',  dot: 'bg-rose-500' },
  medium: { cls: 'border-l-amber-400', dot: 'bg-amber-500' },
  low:    { cls: 'border-l-sky-400',   dot: 'bg-sky-500' },
};

export default function AiBrainTab({ onAskAI }: AiBrainTabProps) {
  const [brain, setBrain] = useState<BrainReport | null>(null);
  const [anomalies, setAnomalies] = useState<Anomaly[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [msg, setMsg] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const [b, a] = await Promise.allSettled([getBrain(), getAnomalies()]);
    if (b.status === 'fulfilled' && b.value?.success) setBrain(b.value.data);
    if (a.status === 'fulfilled' && a.value?.success) setAnomalies(a.value.data ?? []);
    setLoadFailed(b.status === 'rejected' && a.status === 'rejected');
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    load();
    const iv = setInterval(() => load(true), 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, []);

  const handleGenerate = async () => {
    setGenerating(true);
    setMsg('Bộ não đang đọc dữ liệu thật (tồn kho · doanh thu · bất thường · gợi ý) và chẩn đoán…');
    try {
      const res = await generateBrain();
      if (res.success) { setBrain(res.data); setAnomalies(res.data.anomalies ?? []); setMsg(''); }
      else setMsg('Không tạo được chẩn đoán — thử lại.');
    } catch (e) {
      setMsg(`Lỗi: ${(e as Error)?.message || 'không tạo được chẩn đoán.'}`);
    } finally { setGenerating(false); }
  };

  const askAI = () => {
    const top = (brain?.actionsToday ?? []).slice(0, 3).map((a) => a.action).join('; ');
    onAskAI(
      'Dựa trên chẩn đoán của Bộ não AI' + (top ? ` (việc đề xuất: ${top})` : '') +
      ', hãy phân tích sâu hơn nguyên nhân gốc rễ và đề xuất kế hoạch hành động chi tiết 7 ngày tới (mã/nhóm hàng, kênh, ngân sách, mức giảm giá), kèm tác động kỳ vọng tới dòng tiền.'
    );
  };

  const health = brain ? HEALTH_META[brain.health] : null;

  return (
    <div className="space-y-5">
      {/* Thanh điều khiển */}
      <div className="glass-panel px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrainCircuit strokeWidth={1.75} className="w-5 h-5 text-[#ededf3] shrink-0" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[#ededf3] leading-tight">Bộ não AI — chẩn đoán &amp; hành động</div>
            <div role="status" aria-live="polite" className="text-[12px] text-[#c3c3cc] leading-tight mt-0.5 truncate">
              {msg || (brain
                ? `Chẩn đoán lúc ${new Date(brain.generatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · dữ liệu ${brain.dataAsOf} · ${brain.provider}`
                : 'Nối tồn kho × doanh thu × bất thường để tìm gốc rễ và việc cần làm.')}
            </div>
            {loadFailed && <div className="text-rose-400 text-[12px] leading-tight mt-0.5">Không tải được dữ liệu — kiểm tra máy chủ</div>}
          </div>
        </div>
        <button onClick={handleGenerate} disabled={generating}
          className={cn('inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-all bg-[#5266eb] text-white hover:brightness-110', generating && 'opacity-60 cursor-not-allowed')}>
          <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', generating && 'animate-spin')} /> {generating ? 'Đang chẩn đoán…' : 'Chẩn đoán ngay'}
        </button>
      </div>

      {/* Sức khỏe dữ liệu — tự bắt số liệu cũ/đứt/đứng */}
      <DataHealthCard />

      {loading ? (
        <>
          <div className="skeleton h-32 rounded-xl" />
          <div className="grid md:grid-cols-2 gap-4"><div className="skeleton h-56 rounded-xl" /><div className="skeleton h-56 rounded-xl" /></div>
        </>
      ) : (
        <>
          {/* Hero chẩn đoán */}
          <div className="relative overflow-hidden rounded-xl bg-[#1e1e2a] p-6 shadow-[0_10px_30px_rgba(0,0,0,.35)]">
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5">
                  <span className="text-[12px] text-[#cdddff] font-semibold">Chẩn đoán tổng thể</span>
                  {health && (
                    <span className={cn('inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border', health.cls)}>
                      <span className={cn('w-1.5 h-1.5 rounded-full', health.dot)} /> {health.label}
                    </span>
                  )}
                </div>
                <p className="text-[15px] text-white mt-2 leading-relaxed max-w-3xl">
                  {brain?.diagnosis || 'Chưa có chẩn đoán. Bấm "Chẩn đoán ngay" để Bộ não AI đọc dữ liệu thật và phân tích gốc rễ.'}
                </p>
              </div>
              {brain && (
                <button onClick={askAI}
                  className="flex items-center gap-2 bg-transparent border border-white/15 hover:bg-[#272735] text-[#ededf3] px-4 py-2.5 rounded-md text-xs font-semibold transition-all shrink-0">
                  <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> Phân tích sâu (chat)
                </button>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-2 gap-4 stagger-in">
            {/* Hành động hôm nay */}
            <div className="glass-panel p-5 border-t-2 border-t-emerald-400">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold font-display text-[#ededf3]">Việc nên làm hôm nay</h3>
                <span className="ml-auto text-[12px] font-semibold text-[#c3c3cc] bg-[#272735] border border-white/10 px-2 py-0.5 rounded-full">{brain?.actionsToday.length ?? 0}</span>
              </div>
              {!brain?.actionsToday.length ? (
                <p className="py-6 text-center text-sm text-[#c3c3cc]">Chưa có. Bấm “Chẩn đoán ngay”.</p>
              ) : (
                <ol className="space-y-3">
                  {brain.actionsToday.map((a, i) => (
                    <li key={`${a.priority}-${i}`} className="flex gap-3">
                      <span className="shrink-0 w-6 h-6 rounded-full bg-[#5266eb] text-white text-[12px] font-bold flex items-center justify-center">{a.priority}</span>
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-[#ededf3] leading-snug">{a.action}</div>
                        <div className="text-[12px] text-[#c3c3cc] mt-0.5 leading-snug">{a.why}</div>
                        {a.impact && <div className="text-[12px] text-emerald-400 mt-0.5 flex items-center gap-1"><TrendingUp strokeWidth={1.75} className="w-3 h-3" />{a.impact}</div>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* Bất thường */}
            <div className="glass-panel p-5 border-t-2 border-t-amber-400">
              <div className="flex items-center gap-2 mb-3">
                <Activity strokeWidth={1.75} className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold font-display text-[#ededf3]">Bất thường so lịch sử</h3>
                <span className="ml-auto text-[12px] font-semibold text-[#c3c3cc] bg-[#272735] border border-white/10 px-2 py-0.5 rounded-full">{anomalies.length}</span>
              </div>
              {!anomalies.length ? (
                <div className="py-6 text-center text-sm text-[#c3c3cc] flex flex-col items-center gap-1.5">
                  <CheckCircle2 strokeWidth={1.5} className="w-6 h-6 text-emerald-400" />
                  Không có bất thường nổi bật — kho &amp; doanh thu đang theo nhịp bình thường.
                </div>
              ) : (
                <ul className="space-y-2.5 max-h-[420px] overflow-y-auto scrollbar-thin -mx-1 px-1">
                  {anomalies.map((a) => (
                    <li key={a.id} className={cn('border-l-2 bg-[#272735] rounded-r-md px-3 py-2', SEV_META[a.severity].cls)}>
                      <div className="text-[13px] font-semibold text-[#ededf3] leading-snug flex items-center gap-1.5">
                        <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', SEV_META[a.severity].dot)} />{a.title}
                      </div>
                      <div className="text-[12px] text-[#c3c3cc] mt-0.5 leading-snug">{a.detail}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Cần theo dõi */}
          {brain?.watchList?.length ? (
            <div className="glass-panel p-5">
              <div className="flex items-center gap-2 mb-3">
                <Eye strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />
                <h3 className="text-sm font-bold font-display text-[#ededf3]">Cần theo dõi</h3>
              </div>
              <ul className="grid sm:grid-cols-2 gap-2">
                {brain.watchList.map((w, i) => (
                  <li key={i} className="text-[13px] text-[#ededf3] flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#70707d] mt-1.5 shrink-0" />{w}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="text-[12px] text-[#c3c3cc] flex items-start gap-1.5 px-1">
            <AlertTriangle strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            Bất thường &amp; KPI tính bằng công thức (đáng tin). Chẩn đoán &amp; hành động do AI diễn giải từ số thật — tham khảo, quyết định cuối là của bạn.
          </p>
        </>
      )}
    </div>
  );
}
