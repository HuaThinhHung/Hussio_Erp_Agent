'use client';

import { useState, useEffect } from 'react';
import { Stethoscope, RotateCw, CheckCircle2, AlertTriangle, XCircle } from '@/components/ui/icons';
import { getDataHealth, DataHealth, HealthStatus } from '@/lib/api';
import { cn } from '@/lib/utils';

const DOT: Record<HealthStatus, string> = { ok: 'bg-emerald-500', warn: 'bg-amber-500', error: 'bg-rose-500' };
const ICON: Record<HealthStatus, React.ReactNode> = {
  ok:    <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-emerald-400" />,
  warn:  <AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-amber-400" />,
  error: <XCircle strokeWidth={1.75} className="w-4 h-4 text-rose-400" />,
};
const OVERALL_LABEL: Record<HealthStatus, string> = { ok: 'Tốt', warn: 'Cần chú ý', error: 'Có lỗi' };

export default function DataHealthCard() {
  const [data, setData] = useState<DataHealth | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getDataHealth();
    if (res?.success) setData(res.data);
    if (!quiet) setLoading(false);
  };

  useEffect(() => {
    load();
    const iv = setInterval(() => load(true), 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, []);

  return (
    <div className="glass-panel p-5">
      <div className="flex items-center gap-2 mb-3">
        <Stethoscope strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" />
        <h3 className="text-sm font-bold font-display text-[#ededf3]">Sức khỏe dữ liệu</h3>
        {data && (
          <span className={cn('inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full border',
            data.overall === 'ok' ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
              : data.overall === 'warn' ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
              : 'bg-rose-500/15 text-rose-400 border-rose-500/30')}>
            <span className={cn('w-1.5 h-1.5 rounded-full', DOT[data.overall])} /> {OVERALL_LABEL[data.overall]}
          </span>
        )}
        <button onClick={() => load()} className="ml-auto text-[#70707d] hover:text-[#ededf3]" title="Làm mới">
          <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
        </button>
      </div>

      {loading && !data ? (
        <div className="skeleton h-24 rounded-lg" />
      ) : !data ? (
        <p className="text-sm text-[#c3c3cc] py-3">Không tải được trạng thái dữ liệu.</p>
      ) : (
        <ul className="space-y-2">
          {data.items.map((it) => (
            <li key={it.key} className="flex items-start gap-2.5">
              <span className="mt-0.5 shrink-0">{ICON[it.status]}</span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[#ededf3] leading-tight">{it.label}</div>
                <div className="text-[12px] text-[#c3c3cc] leading-snug">{it.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
