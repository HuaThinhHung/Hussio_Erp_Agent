'use client';

import { useState, useEffect } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck, User } from '@/components/ui/icons';
import { checkAccess, login } from '@/lib/api';

/**
 * Màn ĐĂNG NHẬP — phong cách "Mercury · Mountain Top Command Center":
 *   • Nền tối near-black (deep-space → midnight-slate) + khí quyển "twilight" dựng
 *     bằng CSS thuần (gradient + dải núi SVG + hạt sao mờ) — KHÔNG ảnh bản quyền.
 *   • Chữ off-white (starlight), headline mảnh (Inter 300), nhiều khoảng thở.
 *   • Accent xanh tím #5266eb CHỈ cho nút chính. Nút pill bo tròn.
 *   • Giữ NGUYÊN logic auth.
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
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-[#1e1e2a]">
        <Loader2 strokeWidth={1.75} className="w-6 h-6 text-[#70707d] animate-spin" />
      </div>
    );
  }

  // status === 'need'
  const inputCls =
    'w-full bg-transparent border border-[#70707d]/45 focus:border-[#ededf3]/80 rounded-full ' +
    'pl-11 pr-4 py-3.5 text-[15px] text-[#ededf3] placeholder-[#70707d] outline-none ' +
    'transition-colors duration-200';

  return (
    <div className="login-dark relative min-h-[100dvh] w-screen overflow-hidden bg-[#1e1e2a] text-[#ededf3] font-sans flex flex-col">
      {/* ── Khí quyển twilight (CSS thuần) ───────────────────── */}
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(135% 95% at 50% -12%, #32323f 0%, #21212c 44%, #171721 100%)' }} />
      {/* hạt sao mờ */}
      <div aria-hidden className="absolute inset-0 opacity-[0.05] pointer-events-none"
        style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)', backgroundSize: '34px 34px' }} />
      {/* dải núi (mountain top) — 2 lớp tạo chiều sâu */}
      <svg aria-hidden viewBox="0 0 1440 320" preserveAspectRatio="none"
        className="absolute bottom-0 inset-x-0 w-full h-[40%] pointer-events-none">
        <path d="M0,320 L0,200 L250,135 L470,225 L700,120 L960,245 L1185,150 L1440,235 L1440,320 Z" fill="#15151d" />
        <path d="M0,320 L0,255 L300,205 L560,275 L820,195 L1080,285 L1320,215 L1440,270 L1440,320 Z" fill="#101017" />
      </svg>
      {/* vignette mép */}
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ boxShadow: 'inset 0 0 220px 60px rgba(10,10,16,0.55)' }} />

      {/* ── Top bar ──────────────────────────────────────────── */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 h-16 shrink-0">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hussio-logo-clean.png" alt="HUSSIO" className="h-7 w-auto object-contain"
            style={{ filter: 'brightness(0) invert(1)' }} />
          <span className="text-[13px] tracking-[0.24em] font-medium text-[#ededf3]">HUSSIO</span>
        </div>
        <span className="text-[12px] tracking-wide text-[#c3c3cc]">Trung tâm điều hành</span>
      </header>

      {/* ── Trung tâm: form ──────────────────────────────────── */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-6 py-8">
        <form onSubmit={submit} className="w-full max-w-[400px]">
          <p className="text-[12px] tracking-[0.22em] uppercase text-[#c3c3cc] mb-5">HUSSIO · ERP Agent</p>

          <h1 className="text-[40px] sm:text-[46px] leading-[1.08] font-light tracking-[0.01em] text-[#ededf3]">
            Đăng nhập
          </h1>
          <p className="text-[15px] leading-relaxed text-[#c3c3cc] mt-3 mb-9">
            Trung tâm điều hành kho · doanh thu · AI cho thương hiệu HUSSIO.
          </p>

          {/* Tài khoản */}
          <div className="relative mb-3">
            <User strokeWidth={1.75} className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#70707d]" />
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Tài khoản"
              autoFocus
              autoComplete="username"
              className={inputCls}
            />
          </div>

          {/* Mật khẩu */}
          <div className="relative">
            <Lock strokeWidth={1.75} className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#70707d]" />
            <input
              id="login-password"
              type={show ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mật khẩu"
              autoComplete="current-password"
              className={inputCls + ' pr-12'}
            />
            <button type="button" onClick={() => setShow((s) => !s)}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-[#70707d] hover:text-[#ededf3] transition-colors"
              aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} aria-pressed={show}
              title={show ? 'Ẩn' : 'Hiện'}>
              {show ? <EyeOff strokeWidth={1.75} className="w-4 h-4" /> : <Eye strokeWidth={1.75} className="w-4 h-4" />}
            </button>
          </div>

          {error && <p className="text-[13px] text-rose-400 mt-3">{error}</p>}

          <button type="submit" disabled={busy}
            className="w-full mt-7 bg-[#5266eb] hover:brightness-110 text-white rounded-full py-3.5
                       text-[15px] font-medium transition-all disabled:opacity-60
                       flex items-center justify-center gap-2">
            {busy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <ShieldCheck strokeWidth={1.75} className="w-4 h-4" />}
            {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </button>

          <p className="text-[12px] leading-relaxed text-[#70707d] mt-6">
            Phiên đăng nhập được ghi nhớ trên thiết bị này. Liên hệ quản trị nếu quên mật khẩu.
          </p>
        </form>
      </main>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="relative z-10 text-center text-[11px] text-[#70707d] pb-6 shrink-0">
        © HUSSIO 2026 · Thời trang nam công sở
      </footer>
    </div>
  );
}
