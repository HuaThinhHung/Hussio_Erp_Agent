'use client';

import { useState, useEffect, useRef } from 'react';
import { Lock, Loader2, Eye, EyeOff, ShieldCheck, User } from '@/components/ui/icons';
import { checkAccess, login } from '@/lib/api';
import ThemeToggle from './ThemeToggle';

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

/**
 * DogFace — gương mặt cún HOẠT HÌNH dễ thương của HUSSIO (SVG thuần):
 *   • 2 mắt to, TRÒNG đảo theo con trỏ realtime (rAF + lerp) + tự CHỚP MẮT
 *   • đầu nghiêng nhẹ theo con trỏ + lơ lửng; vòng cổ nhắc tới greyhound
 *   • không ảnh/không credit. prefers-reduced-motion → đứng yên.
 */
function DogFace() {
  const rootRef   = useRef<SVGSVGElement>(null);
  const pupilsRef = useRef<SVGGElement>(null);
  const lidsRef   = useRef<SVGGElement>(null);
  const target = useRef({ x: 0, y: 0 });
  const cur    = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const aimAt = (clientX: number, clientY: number) => {
      const el = rootRef.current; if (!el) return;
      const r = el.getBoundingClientRect();
      target.current.x = clamp((clientX - (r.left + r.width / 2)) / (r.width * 0.65), -1, 1);
      target.current.y = clamp((clientY - (r.top + r.height / 2)) / (r.height * 0.65), -1, 1);
    };
    const onMove  = (e: MouseEvent) => aimAt(e.clientX, e.clientY);
    const onTouch = (e: TouchEvent) => { const t = e.touches[0]; if (t) aimAt(t.clientX, t.clientY); };
    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('touchmove', onTouch, { passive: true });
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onTouch);
    };
    if (reduce) { cleanup(); return cleanup; }

    let raf = 0, last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(64, now - last); last = now;
      const k = 1 - Math.pow(0.0018, dt / 1000);
      cur.current.x = lerp(cur.current.x, target.current.x, k);
      cur.current.y = lerp(cur.current.y, target.current.y, k);
      const x = cur.current.x, y = cur.current.y;
      const bob = Math.sin(now / 1000 * 1.1) * 3;
      if (pupilsRef.current) pupilsRef.current.style.transform = `translate(${(x * 6).toFixed(2)}px, ${(y * 3.5).toFixed(2)}px)`;
      if (rootRef.current)   rootRef.current.style.transform   = `translateY(${bob.toFixed(2)}px) rotate(${(x * 3).toFixed(2)}deg)`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); cleanup(); };
  }, []);

  // tự chớp mắt định kỳ
  useEffect(() => {
    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    let t1: ReturnType<typeof setTimeout>, t2: ReturnType<typeof setTimeout>, alive = true;
    const blink = () => {
      if (!alive) return;
      const l = lidsRef.current;
      if (l) { l.style.transform = 'scaleY(1)'; t2 = setTimeout(() => { if (l) l.style.transform = 'scaleY(0)'; }, 120); }
      t1 = setTimeout(blink, 2400 + Math.random() * 3000);
    };
    t1 = setTimeout(blink, 1400);
    return () => { alive = false; clearTimeout(t1); clearTimeout(t2); };
  }, []);

  return (
    <div className="w-[58%] max-w-[180px] sm:max-w-[330px] aspect-square flex items-center justify-center select-none">
      <svg ref={rootRef} viewBox="0 0 240 240" className="w-full h-full will-change-transform" style={{ overflow: 'visible' }}>
        {/* tai cụp mềm — dễ thương */}
        <path d="M84 96 C52 78 36 112 48 150 C58 174 88 160 92 124 Z"   fill="#E6D9BD" />
        <path d="M156 96 C188 78 204 112 192 150 C182 174 152 160 148 124 Z" fill="#E6D9BD" />
        <path d="M82 106 C62 96 54 120 62 144 C70 160 86 150 88 126 Z"  fill="#CDBE9E" />
        <path d="M158 106 C178 96 186 120 178 144 C170 160 154 150 152 126 Z" fill="#CDBE9E" />
        {/* đầu tròn mềm */}
        <ellipse cx="120" cy="124" rx="78" ry="74" fill="#EDE3CC" />
        {/* mõm sáng tròn */}
        <ellipse cx="120" cy="160" rx="46" ry="36" fill="#FBF6EA" />
        {/* má hồng */}
        <ellipse cx="78"  cy="150" rx="14" ry="8.5" fill="#F0A6A0" opacity="0.5" />
        <ellipse cx="162" cy="150" rx="14" ry="8.5" fill="#F0A6A0" opacity="0.5" />
        {/* mắt TO */}
        <ellipse cx="94"  cy="118" rx="20" ry="22" fill="#ffffff" />
        <ellipse cx="146" cy="118" rx="20" ry="22" fill="#ffffff" />
        {/* tròng to — đảo theo con trỏ */}
        <g ref={pupilsRef} style={{ willChange: 'transform' }}>
          <circle cx="94"  cy="122" r="12" fill="#101a2f" />
          <circle cx="146" cy="122" r="12" fill="#101a2f" />
          <circle cx="89"  cy="116" r="4.4" fill="#ffffff" />
          <circle cx="141" cy="116" r="4.4" fill="#ffffff" />
          <circle cx="98"  cy="127" r="1.8" fill="#ffffff" opacity="0.7" />
          <circle cx="150" cy="127" r="1.8" fill="#ffffff" opacity="0.7" />
        </g>
        {/* mí mắt — chớp */}
        <g ref={lidsRef} style={{ transformBox: 'fill-box', transformOrigin: 'center top', transform: 'scaleY(0)', transition: 'transform .09s ease' }}>
          <ellipse cx="94"  cy="118" rx="21" ry="23" fill="#EDE3CC" />
          <ellipse cx="146" cy="118" rx="21" ry="23" fill="#EDE3CC" />
        </g>
        {/* mũi tròn xinh */}
        <ellipse cx="120" cy="150" rx="11" ry="8.5" fill="#1B2A41" />
        <ellipse cx="116" cy="147" rx="3.2" ry="2" fill="#ffffff" opacity="0.6" />
        {/* miệng cười + lưỡi */}
        <path d="M120 158 L120 167 M120 167 Q106 178 98 169 M120 167 Q134 178 142 169"
          fill="none" stroke="#1B2A41" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M111 173 Q120 186 129 173 Z" fill="#F0888F" />
        {/* vòng cổ + thẻ tên */}
        <path d="M74 196 Q120 217 166 196" fill="none" stroke="#1B2A41" strokeWidth="9" strokeLinecap="round" />
        <circle cx="120" cy="212" r="8" fill="#C9A961" stroke="#1B2A41" strokeWidth="2" />
      </svg>
    </div>
  );
}

/* ── Lời chào + đồng hồ realtime ──────────────────────────── */
const WD = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
const p2 = (n: number) => String(n).padStart(2, '0');

function RealtimeGreeting() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <div className="min-h-[72px]" />;
  const h = now.getHours();
  const hi = h < 11 ? 'Chào buổi sáng' : h < 13 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const time = `${p2(now.getHours())}:${p2(now.getMinutes())}:${p2(now.getSeconds())}`;
  const date = `${WD[now.getDay()]} · ${p2(now.getDate())}/${p2(now.getMonth() + 1)}/${now.getFullYear()}`;
  return (
    <div className="text-center select-none">
      <p className="text-[15px] font-medium text-navy-50">{hi}, anh 👋</p>
      <p className="mt-1 font-mono text-[24px] leading-none tracking-wide text-white tabular-nums">{time}</p>
      <p className="mt-2 text-[11px] tracking-wide text-navy-300">{date}<span className="hidden sm:inline"> · HUSSIO đang dõi theo con trỏ của anh</span></p>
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
    <div className="min-h-[100dvh] w-full flex flex-col md:flex-row bg-cream md:h-[100dvh] md:overflow-hidden">
      {/* Nút sáng/tối — góc trên phải (trên panel navy) */}
      <div className="absolute top-4 right-4 z-30">
        <ThemeToggle className="flex items-center justify-center w-9 h-9 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors" />
      </div>
      {/* ── TRÁI: Form ───────────────────────────────────────── */}
      <div className="order-2 md:order-1 w-full md:w-[45%] md:max-w-[540px] flex-1 md:flex-none flex items-center justify-center px-6 py-8 sm:px-10 bg-cream">
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="mb-6 sm:mb-8">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hussio-logo-full.png" alt="HUSSIO" className="h-20 sm:h-28 md:h-32 w-auto object-contain" />
            <p className="text-[12px] text-navy-500 font-medium tracking-wide mt-3">ERP · WMS · AI Agent</p>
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
      <div className="order-1 md:order-2 md:flex-1 relative overflow-hidden bg-navy-800 flex flex-col items-center justify-center min-h-[38vh] md:min-h-[48vh] py-5 md:py-0 md:h-auto">
        {/* nền chấm mờ */}
        <div className="absolute inset-0 opacity-[0.05] pointer-events-none"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, #fff 1px, transparent 0)', backgroundSize: '26px 26px' }} />

        {/* masthead */}
        <div className="absolute top-5 left-6 z-10 text-[11px] tracking-[0.2em] text-navy-300 select-none">ERP · WMS · AI AGENT</div>

        {/* Cún hoạt hình — nhìn theo con trỏ */}
        <DogFace />

        {/* lời chào + đồng hồ realtime — mobile (trong luồng, ngay dưới cún) */}
        <div className="md:hidden mt-4 px-6 z-10">
          <RealtimeGreeting />
        </div>

        {/* lời chào + đồng hồ realtime — desktop */}
        <div className="hidden md:block absolute bottom-11 inset-x-0 z-10 px-8">
          <RealtimeGreeting />
        </div>

        <div className="hidden md:block absolute bottom-5 inset-x-0 z-10 text-center text-[11px] text-navy-300 select-none">
          © HUSSIO 2026 · Thời trang nam công sở
        </div>
      </div>
    </div>
  );
}
