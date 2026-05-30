'use client';

import { useState, useEffect } from 'react';
import { Lock, Loader2 } from 'lucide-react';
import { checkAccess, setAccessCode } from '@/lib/api';

/**
 * Khoá truy cập web — CHỈ kích hoạt khi backend đặt APP_ACCESS_CODE.
 * Mặc định (không đặt) → /api/auth/check trả 200 → hiển thị app ngay, không thấy gì khác.
 */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'ok' | 'need'>('checking');
  const [code, setCode]     = useState('');
  const [error, setError]   = useState('');
  const [busy, setBusy]     = useState(false);

  const verify = async () => {
    try { await checkAccess(); setStatus('ok'); }
    catch { setStatus('need'); }
  };

  useEffect(() => { verify(); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true); setError('');
    setAccessCode(code);
    try { await checkAccess(); setStatus('ok'); }
    catch { setError('Mã không đúng. Thử lại.'); }
    finally { setBusy(false); }
  };

  if (status === 'ok') return <>{children}</>;

  if (status === 'checking') {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-cream">
        <Loader2 strokeWidth={1.75} className="w-6 h-6 text-navy-400 animate-spin" />
      </div>
    );
  }

  // status === 'need'
  return (
    <div className="h-screen w-screen flex items-center justify-center bg-navy-800 p-4">
      <form onSubmit={submit} className="bg-white rounded-xl shadow-navy p-8 w-full max-w-sm">
        <div className="w-11 h-11 rounded-lg bg-navy-800 flex items-center justify-center mx-auto mb-4">
          <Lock strokeWidth={1.75} className="w-5 h-5 text-white" />
        </div>
        <h1 className="text-lg font-bold font-display text-navy-800 text-center">HUSSIO ERP Agent</h1>
        <p className="text-sm text-navy-600 text-center mt-1 mb-5">Nhập mã truy cập để xem báo cáo nội bộ.</p>
        <input
          type="password"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Mã truy cập"
          autoFocus
          className="w-full bg-cream border border-line focus:border-navy-800 rounded-md px-4 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
        />
        {error && <p className="text-[12px] text-rose-600 mt-2">{error}</p>}
        <button type="submit" disabled={busy}
          className="w-full mt-4 bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-sm font-semibold transition-all disabled:opacity-60 flex items-center justify-center gap-2">
          {busy && <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" />} Vào hệ thống
        </button>
      </form>
    </div>
  );
}
