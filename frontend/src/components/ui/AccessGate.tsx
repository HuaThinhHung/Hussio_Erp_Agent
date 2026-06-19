'use client';

import { useState, useEffect, useRef } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck, User } from '@/components/ui/icons';
import { checkAccess, login } from '@/lib/api';

/**
 * Màn ĐĂNG NHẬP — chia đôi:
 *  - TRÁI: form đăng nhập (giữ NGUYÊN logic auth).
 *  - PHẢI: LOGO greyhound HUSSIO thật, PHÓNG TO (trắng trên nền navy), nghiêng/“nhìn”
 *    theo con trỏ chuột THỜI GIAN THỰC (requestAnimationFrame + nội suy lerp → mượt,
 *    cả X lẫn Y) + lơ lửng nhẹ. KHÔNG dùng video. Tôn trọng prefers-reduced-motion.
 * Logic cổng giữ nguyên: /api/auth/check.
 */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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

/**
 * LogoMascot — logo greyhound HUSSIO phóng to, nghiêng theo con trỏ (3D parallax).
 *  - target = mục tiêu tính từ con trỏ; cur = giá trị nội suy mỗi frame (mượt).
 *  - transform: perspective + rotateX/Y theo con trỏ + dịch nhẹ + lơ lửng (bob).
 *  - Hỗ trợ cả chuột & chạm; prefers-reduced-motion → đứng yên.
 */
function LogoMascot() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLImageElement>(null);
  const target  = useRef({ x: 0, y: 0 });
  const cur     = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const aimAt = (clientX: number, clientY: number) => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      target.current.x = clamp((clientX - cx) / (r.width * 0.7), -1, 1);
      target.current.y = clamp((clientY - cy) / (r.height * 0.7), -1, 1);
    };
    const onMove  = (e: MouseEvent) => aimAt(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (t) aimAt(t.clientX, t.clientY); };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onTouch);
    };

    if (reduce) {
      if (logoRef.current) logoRef.current.style.transform = 'none';
      cleanup();
      return cleanup;
    }

    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const k = 1 - Math.pow(0.0016, dt / 1000); // lerp độc lập framerate → mượt
      cur.current.x = lerp(cur.current.x, target.current.x, k);
      cur.current.y = lerp(cur.current.y, target.current.y, k);

      const x = cur.current.x, y = cur.current.y;
      const bob = Math.sin(now / 1000 * 1.1) * 5;   // lơ lửng nhẹ (px)
      if (logoRef.current) {
        logoRef.current.style.transform =
          `perspective(1100px) rotateY(${(x * 12).toFixed(2)}deg) rotateX(${(-y * 10).toFixed(2)}deg) ` +
          `translate3d(${(x * 14).toFixed(2)}px, ${(y * 10 + bob).toFixed(2)}px, 0)`;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => { cancelAnimationFrame(raf); cleanup(); };
  }, []);

  return (
    <div ref={wrapRef} className="relative w-full flex items-center justify-center select-none" style={{ perspective: '1100px' }}>
      {/* vầng sáng mờ rất nhẹ sau logo — tạo chiều sâu, không glow chói */}
      <div className="absolute w-[58%] aspect-square rounded-full bg-white/[0.04] blur-2xl pointer-events-none" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={logoRef}
        src="/hussio-logo-full.png"
        alt="HUSSIO"
        draggable={false}
        className="relative w-[74%] max-w-[400px] object-contain will-change-transform [filter:brightness(0)_invert(1)]"
      />
    </div>
  );
}

export default function AccessGate({ children }: { children: React.ReactNode }) {
  const [status, setStatus]     = useState<'checking' | 'ok' | 'need'>('checking');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow]         = useState(false);
  const [error, setError]       = useState('');
  const [busy, setBusy]         = useState(false);

  const greet = useTypewriter('Xin chào anh. Di chuột để HUSSIO dõi theo — rồi mời đăng nhập.');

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
      <div className="h-[100dvh] w-screen flex items-center justify-center bg-cream">
        <Loader2 strokeWidth={1.75} className="w-6 h-6 text-navy-400 animate-spin" />
      </div>
    );
  }

  // status === 'need'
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

      {/* ── PHẢI: Logo greyhound to, dõi theo chuột ──────────── */}
      <div className="order-1 md:order-2 flex-1 relative overflow-hidden bg-navy-800 flex flex-col items-center justify-center h-[40vh] md:h-auto">
        {/* nền chấm mờ */}
        <div className="absolute inset-0 opacity-[0.05] pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '26px 26px' }} />

        {/* masthead */}
        <div className="absolute top-5 left-6 z-10 text-[11px] tracking-[0.2em] text-navy-300 select-none">ERP · WMS · AI AGENT</div>

        {/* Logo mascot */}
        <LogoMascot />

        {/* lời chào (typewriter) — desktop */}
        <p className="hidden md:block absolute bottom-12 inset-x-0 z-10 px-8 mx-auto max-w-[380px] text-center text-[14px] text-navy-50 leading-relaxed min-h-[44px]">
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
