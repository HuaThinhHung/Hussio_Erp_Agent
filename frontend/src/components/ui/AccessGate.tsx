'use client';

import { useState, useEffect } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { checkAccess, setAccessCode } from '@/lib/api';

/**
 * Màn đăng nhập web — CHỈ kích hoạt khi backend đặt APP_ACCESS_CODE.
 * Mặc định (không đặt) → /api/auth/check trả 200 → vào thẳng app, không hiện gì.
 * Phiên được ghi nhớ trên thiết bị (localStorage) → lần sau không phải nhập lại.
 */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<'checking' | 'ok' | 'need'>('checking');
  const [code, setCode]     = useState('');
  const [show, setShow]     = useState(false);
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
    catch { setError('Mật khẩu không đúng. Vui lòng thử lại.'); }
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

  // status === 'need' → màn đăng nhập
  return (
    <div className="h-screen w-screen flex items-center justify-center bg-navy-800 p-4 relative overflow-hidden">
      {/* nền trang trí nhẹ */}
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-white/5" />
      <div className="absolute -bottom-28 -left-20 w-80 h-80 rounded-full bg-white/5" />

      <form onSubmit={submit} className="relative z-10 bg-white rounded-2xl shadow-navy p-8 w-full max-w-sm">
        {/* Brand */}
        <div className="flex flex-col items-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-navy-800 flex items-center justify-center mb-3">
            <span className="text-white font-bold font-display text-2xl leading-none">H</span>
          </div>
          <h1 className="text-lg font-bold font-display text-navy-800 tracking-tightish">HUSSIO ERP Agent</h1>
          <p className="text-[13px] text-navy-500 mt-0.5">Trung tâm điều hành nội bộ</p>
        </div>

        <label className="block text-[13px] font-semibold text-navy-700 mb-1.5">Mật khẩu truy cập</label>
        <div className="relative">
          <Lock strokeWidth={1.75} className="absolute left-3 top-3 w-4 h-4 text-navy-300" />
          <input
            type={show ? 'text' : 'password'}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Nhập mật khẩu công ty"
            autoFocus
            className="w-full bg-cream border border-line focus:border-navy-800 rounded-md pl-9 pr-10 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
          <button type="button" onClick={() => setShow((s) => !s)}
            className="absolute right-3 top-3 text-navy-300 hover:text-navy-700" tabIndex={-1}
            title={show ? 'Ẩn' : 'Hiện'}>
            {show ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
          </button>
        </div>

        {error && <p className="text-[12px] text-rose-600 mt-2 flex items-center gap-1">{error}</p>}

        <button type="submit" disabled={busy}
          className="w-full mt-5 bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-sm font-semibold transition-all disabled:opacity-60 flex items-center justify-center gap-2">
          {busy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <ShieldCheck strokeWidth={1.75} className="w-4 h-4" />}
          {busy ? 'Đang kiểm tra...' : 'Vào hệ thống'}
        </button>

        <p className="text-[12px] text-navy-400 text-center mt-4 leading-relaxed">
          Phiên đăng nhập được ghi nhớ trên thiết bị này.<br />Liên hệ quản trị nếu quên mật khẩu.
        </p>
      </form>
    </div>
  );
}
