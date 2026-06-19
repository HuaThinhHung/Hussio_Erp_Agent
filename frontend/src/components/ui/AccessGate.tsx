'use client';

import { useState, useEffect, useRef } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck, User } from '@/components/ui/icons';
import { checkAccess, login } from '@/lib/api';

/**
 * Màn ĐĂNG NHẬP — bố cục chia đôi:
 *  - TRÁI: form đăng nhập trên nền kem sạch.
 *  - PHẢI: panel thương hiệu 3D — logo chó nổi khối, NGHIÊNG theo con trỏ chuột.
 * Logic cổng giữ nguyên: /api/auth/check → gate=false hoặc đã có token ⇒ vào thẳng.
 */

function useTypewriter(text: string, speed = 38, startDelay = 650) {
  const [out, setOut] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    setOut(''); setDone(false);
    let i = 0;
    let timer: ReturnType<typeof setInterval>;
    const start = setTimeout(() => {
      timer = setInterval(() => {
        i += 1;
        setOut(text.slice(0, i));
        if (i >= text.length) { clearInterval(timer); setDone(true); }
      }, speed);
    }, startDelay);
    return () => { clearTimeout(start); clearInterval(timer); };
  }, [text, speed, startDelay]);
  return { out, done };
}

export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus]     = useState<'checking' | 'ok' | 'need'>('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow]         = useState(false);
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);

  const tiltRef = useRef<HTMLDivElement>(null);

  const greet = useTypewriter('Xin chào anh. Mời đăng nhập trung tâm điều hành HUSSIO.');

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

  // Hiệu ứng 3D: panel thương hiệu nghiêng nhẹ theo con trỏ chuột
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const card = tiltRef.current;
      if (!card) return;
      const r = card.getBoundingClientRect();
      if (!r.width) return;
      const px = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);   // -1..1
      const py = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);  // -1..1
      const max = 9;
      card.style.transform = `rotateY(${Math.max(-1, Math.min(1, px)) * max}deg) rotateX(${Math.max(-1, Math.min(1, -py)) * max}deg)`;
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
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

  // status === 'need' → màn đăng nhập chia đôi
  return (
    <div className="h-[100dvh] w-screen flex flex-col md:flex-row bg-cream overflow-hidden">
      {/* ── TRÁI: Form ───────────────────────────────────────── */}
      <div className="order-2 md:order-1 w-full md:w-[45%] md:max-w-[540px] flex items-center justify-center px-6 py-8 sm:px-10 bg-cream">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="flex items-center gap-2.5 mb-9">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hussio-logo.png" alt="HUSSIO" className="w-9 h-9 object-contain rounded-md border border-line/60 bg-white" />
            <div>
              <div className="text-[15px] font-bold font-display text-navy-800 tracking-tightish leading-none">HUSSIO</div>
              <div className="text-[11px] text-navy-500 mt-1">ERP · WMS · AI Agent</div>
            </div>
          </div>

          <h1 className="text-2xl font-bold font-display text-navy-800 tracking-tightish">Đăng nhập</h1>
          <p className="text-[13px] text-navy-500 mt-1 mb-7">Trung tâm điều hành nội bộ HUSSIO</p>

          <label htmlFor="login-username" className="block text-[13px] font-semibold text-navy-700 mb-1.5">Tài khoản</label>
          <div className="relative mb-3.5">
            <User strokeWidth={1.75} className="absolute left-3 top-3 w-4 h-4 text-navy-300" />
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Nhập tài khoản"
              autoFocus
              autoComplete="username"
              className="w-full bg-white border border-line focus:border-navy-800 rounded-md pl-9 pr-3 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
            />
          </div>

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
              className="w-full bg-white border border-line focus:border-navy-800 rounded-md pl-9 pr-10 py-2.5 text-sm text-charcoal outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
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
            className="w-full mt-6 bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-sm font-semibold transition-all disabled:opacity-60 flex items-center justify-center gap-2">
            {busy ? <Loader2 strokeWidth={1.75} className="w-4 h-4 animate-spin" /> : <ShieldCheck strokeWidth={1.75} className="w-4 h-4" />}
            {busy ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>

          <p className="text-[12px] text-navy-400 mt-5 leading-relaxed">
            Phiên đăng nhập được ghi nhớ trên thiết bị này. Liên hệ quản trị nếu quên mật khẩu.
          </p>
        </form>
      </div>

      {/* ── PHẢI: Panel thương hiệu 3D (nghiêng theo chuột) ──── */}
      <div
        className="order-1 md:order-2 flex-1 relative overflow-hidden bg-navy-800 flex items-center justify-center h-[34vh] md:h-auto"
        style={{ perspective: '1100px' }}
      >
        {/* nền chấm mờ — không glow */}
        <div className="absolute inset-0 opacity-[0.05] pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '26px 26px' }} />

        {/* masthead */}
        <div className="absolute top-5 left-6 z-10 flex items-center gap-2.5">
          <span className="text-[15px] font-display font-bold tracking-[0.22em] text-white">HUSSIO</span>
          <span className="text-[11px] text-navy-300 border-l border-white/15 pl-2.5 tracking-wide">ERP AGENT</span>
        </div>

        {/* Card 3D */}
        <div
          ref={tiltRef}
          className="relative z-[1] flex flex-col items-center transition-transform duration-150 ease-out will-change-transform"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <div
            className="w-28 h-28 rounded-2xl bg-white border border-white/10 flex items-center justify-center p-3 shadow-navy"
            style={{ transform: 'translateZ(45px)' }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hussio-logo.png" alt="HUSSIO" className="w-full h-full object-contain" />
          </div>
          <span className="mt-5 text-[26px] font-display font-bold tracking-[0.18em] text-white" style={{ transform: 'translateZ(28px)' }}>HUSSIO</span>
          <div className="mt-3 w-10 h-0.5 bg-gold" style={{ transform: 'translateZ(20px)' }} />
          <p className="mt-3 text-[13px] text-navy-200 text-center max-w-[260px] leading-relaxed" style={{ transform: 'translateZ(14px)' }}>
            Trung tâm điều hành · Thời trang nam công sở
          </p>
        </div>

        {/* lớp phủ tối nhẹ dưới */}
        <div className="absolute inset-x-0 bottom-0 h-1/4 bg-gradient-to-t from-navy-900/60 to-transparent pointer-events-none" />

        {/* lời chào (typewriter) — desktop */}
        <p className="hidden md:block absolute bottom-12 inset-x-0 z-10 px-8 mx-auto max-w-[360px] text-center text-[14px] text-navy-50 leading-relaxed min-h-[44px]">
          {greet.out}
          {!greet.done && <span className="cursor-blink inline-block w-[2px] h-[1.05em] bg-navy-50 align-middle ml-0.5" />}
        </p>

        <div className="hidden md:block absolute bottom-5 inset-x-0 z-10 text-center text-[11px] text-navy-300 select-none">
          © HUSSIO 2026 · Thời trang nam công sở
        </div>
      </div>
    </div>
  );
}
