'use client';

import { useState, useEffect } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck, User } from 'lucide-react';
import Logo from './Logo';
import { checkAccess, login } from '@/lib/api';

/**
 * Màn ĐĂNG NHẬP web — tài khoản + mật khẩu (admin · ceo).
 * Backend bật cổng (AUTH) → /api/auth/check trả gate=true.
 *  - gate=false → vào thẳng (không khoá).
 *  - gate=true & đã có token hợp lệ → vào thẳng.
 *  - còn lại → hiện form đăng nhập. Token được ghi nhớ trên thiết bị.
 */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus]     = useState<'checking' | 'ok' | 'need'>('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow]         = useState(false);
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);

  const verify = async () => {
    try {
      const res = await checkAccess();
      setStatus(!res.gate || res.authenticated ? 'ok' : 'need');
    } catch {
      setStatus('need');
    }
  };

  useEffect(() => {
    verify();
    // Khi phiên hết hạn giữa chừng (apiFetch phát event) → quay lại màn đăng nhập (KHÔNG reload)
    const onExpired = () => { setStatus('need'); setPassword(''); setError('Phiên đã hết hạn, vui lòng đăng nhập lại.'); };
    window.addEventListener('hussio-auth-expired', onExpired);
    return () => window.removeEventListener('hussio-auth-expired', onExpired);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setBusy(true); setError('');
    try {
      await login(username, password);
      setStatus('ok');
    } catch (err) {
      setError((err as Error)?.message || 'Sai tài khoản hoặc mật khẩu.');
    } finally {
      setBusy(false);
    }
  };

  if (status === 'ok') return <>{children}</>;

  if (status === 'checking') {
    return (
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-cream">
        <Loader2 strokeWidth={1.75} className="w-6 h-6 text-navy-400 animate-spin" />
      </div>
    );
  }

  // status === 'need' → màn đăng nhập
  return (
    <div className="h-[100dvh] w-screen flex items-center justify-center bg-navy-800 p-4 relative overflow-hidden">
      <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-white/5" />
      <div className="absolute -bottom-28 -left-20 w-80 h-80 rounded-full bg-white/5" />

      <form onSubmit={submit} className="relative z-10 bg-white rounded-[10px] shadow-navy p-8 w-full max-w-sm">
        <div className="flex flex-col items-center mb-6">
          <Logo size={56} className="mb-3" />
          <h1 className="text-lg font-bold font-display text-navy-800 tracking-tightish">HUSSIO ERP Agent</h1>
          <p className="text-[13px] text-navy-500 mt-0.5">Đăng nhập trung tâm điều hành</p>
        </div>

        {/* Tài khoản */}
        <label htmlFor="login-username" className="block text-[13px] font-semibold text-navy-700 mb-1.5">Tài khoản</label>
        <div className="relative mb-3">
          <User strokeWidth={1.75} className="absolute left-3 top-3 w-4 h-4 text-navy-300" />
          <input
            id="login-username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Nhập tài khoản"
            autoFocus
            autoComplete="username"
            className="w-full bg-cream border border-line focus:border-navy-800 rounded-md pl-9 pr-3 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
        </div>

        {/* Mật khẩu */}
        <label htmlFor="login-password" className="block text-[13px] font-semibold text-navy-700 mb-1.5">Mật khẩu</label>
        <div className="relative">
          <Lock strokeWidth={1.75} className="absolute left-3 top-3 w-4 h-4 text-navy-300" />
          <input
            id="login-password"
            type={show ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mật khẩu"
            autoComplete="current-password"
            className="w-full bg-cream border border-line focus:border-navy-800 rounded-md pl-9 pr-10 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
          <button type="button" onClick={() => setShow((s) => !s)}
            className="absolute right-3 top-3 text-navy-300 hover:text-navy-700"
            aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={show}
            title={show ? 'Ẩn' : 'Hiện'}>
            {show ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
          </button>
        </div>

        {error && <p className="text-[12px] text-rose-600 mt-2">{error}</p>}

        <button type="submit" disabled={busy}
          className="w-full mt-5 bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-sm font-semibold transition-all disabled:opacity-60 flex items-center justify-center gap-2">
          {busy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <ShieldCheck strokeWidth={1.75} className="w-4 h-4" />}
          {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
        </button>

        <p className="text-[12px] text-navy-400 text-center mt-4 leading-relaxed">
          Phiên đăng nhập được ghi nhớ trên thiết bị này.<br />Liên hệ quản trị nếu quên mật khẩu.
        </p>
      </form>
    </div>
  );
}
