/**
 * ============================================================
 * auth.ts — Đăng nhập 2 tài khoản cố định (admin · ceo)
 * ============================================================
 * Nâng cấp từ "mã truy cập chung" → tài khoản + mật khẩu + token phiên.
 *
 *  • 2 tài khoản mặc định: admin, ceo (đặt qua AUTH_USERS).
 *  • Mật khẩu chung AUTH_PASSWORD (mặc định 'hussio2026' — nên đổi trong .env),
 *    hoặc riêng từng người qua AUTH_PASSWORD_ADMIN / AUTH_PASSWORD_CEO.
 *  • Đăng nhập đúng → phát TOKEN ký HMAC có hạn (không gửi mật khẩu mỗi request).
 *  • So sánh mật khẩu CONSTANT-TIME (crypto.timingSafeEqual) chống dò theo thời gian.
 *
 * ⚠️ Đặt AUTH_PASSWORD + AUTH_SECRET trong backend/.env (gitignored). Mặc định
 *    trong mã chỉ để "chạy ngay" — đổi mật khẩu mạnh + secret ngẫu nhiên cho thật.
 * ============================================================
 */
import crypto from 'crypto';
import { logger } from './logger';

export type Role = 'admin' | 'ceo' | string;
export interface AuthUser { username: string; role: Role }

/** Fallback "cố định" để hệ thống chạy ngay; nên ghi đè bằng .env. */
const DEFAULT_PASSWORD = 'hussio2026';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 ngày (ngắn hơn để giảm hậu quả nếu token bị lộ)

/**
 * Mật khẩu chung. Phân biệt UNSET (undefined → dùng mặc định để chạy ngay) với
 * ĐẶT RỖNG (AUTH_PASSWORD= → cố ý TẮT đăng nhập, không bị mặc định che).
 */
function sharedPassword(): string {
  const v = process.env.AUTH_PASSWORD;
  return (v === undefined ? DEFAULT_PASSWORD : v).trim();
}

// Secret ngẫu nhiên/tiến-trình khi AUTH_SECRET chưa đặt — KHÔNG suy từ mật khẩu
// (đoán được → forge token). Token sẽ reset khi restart; chấp nhận để fail-safe.
let _runtimeSecret = '';
/** Bí mật ký token (HMAC). Ưu tiên AUTH_SECRET ≥32 ký tự; nếu không → random tạm + cảnh báo. */
function authSecret(): string {
  const env = (process.env.AUTH_SECRET || '').trim();
  if (env.length >= 32) return env;
  if (!_runtimeSecret) {
    _runtimeSecret = crypto.randomBytes(32).toString('base64url');
    logger.warn('[Auth] AUTH_SECRET chưa đặt/ngắn (<32) — dùng secret NGẪU NHIÊN tạm: mọi phiên đăng nhập sẽ mất khi restart backend. Hãy đặt AUTH_SECRET ≥32 ký tự trong backend/.env (vd: openssl rand -base64 32).');
  }
  return _runtimeSecret;
}

/** Danh sách tài khoản cố định (mặc định admin + ceo, cùng AUTH_PASSWORD). */
export function listUsers(): Array<AuthUser & { password: string }> {
  const names = (process.env.AUTH_USERS || 'admin,ceo')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const shared = sharedPassword();
  return names.map((name) => {
    const override = process.env[`AUTH_PASSWORD_${name.toUpperCase()}`];
    const lower = name.toLowerCase();
    const role: Role = lower === 'admin' ? 'admin' : lower === 'ceo' ? 'ceo' : lower;
    return { username: name, role, password: ((override ?? shared) || '').trim() };
  });
}

/** Cổng đăng nhập bật khi có ít nhất 1 tài khoản có mật khẩu (mặc định: luôn bật). */
export function authEnabled(): boolean {
  return listUsers().some((u) => u.password.length > 0);
}

/** So sánh chuỗi an toàn theo thời gian (tránh lộ độ dài/khớp qua timing). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  try { return crypto.timingSafeEqual(ba, bb); } catch { return false; }
}

/** Xác thực user/pass → AuthUser nếu đúng, null nếu sai. */
export function verifyCredentials(username: string, password: string): AuthUser | null {
  const uname = (username || '').trim().toLowerCase();
  const u = listUsers().find((x) => x.username.toLowerCase() === uname);
  if (!u || !u.password) return null;
  if (!safeEqual(password || '', u.password)) return null;
  return { username: u.username, role: u.role };
}

function sign(data: string): string {
  return crypto.createHmac('sha256', authSecret()).update(data).digest('base64url');
}

/** Phát hành token phiên ký HMAC (payload base64url + chữ ký), có hạn. */
export function issueToken(user: AuthUser): string {
  const payload = { u: user.username, r: user.role, exp: Date.now() + TOKEN_TTL_MS };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return `${body}.${sign(body)}`;
}

/** Kiểm token → AuthUser nếu hợp lệ, chưa hết hạn, user còn tồn tại. */
export function verifyToken(token: string): AuthUser | null {
  if (!token || token.indexOf('.') < 0) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  if (!safeEqual(sig, sign(body))) return null;     // chữ ký sai → giả mạo
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { u: string; r: string; exp: number };
    if (!p.exp || Date.now() > p.exp) return null;   // hết hạn
    if (!listUsers().some((x) => x.username === p.u)) return null; // user đã bị gỡ
    return { username: p.u, role: p.r };
  } catch {
    return null;
  }
}

/** Đọc token từ header (x-auth-token hoặc Authorization: Bearer). */
export function tokenFromHeaders(h: { 'x-auth-token'?: string; authorization?: string } | Record<string, unknown>): string {
  const x = (h['x-auth-token'] as string) || '';
  if (x) return x.trim();
  const auth = (h['authorization'] as string) || '';
  return auth.replace(/^Bearer\s+/i, '').trim();
}
