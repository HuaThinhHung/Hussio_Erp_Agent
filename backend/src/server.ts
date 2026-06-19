// Tài khoản Q-ERP chính: Mr Hưng (đổi từ TAN_MT ngày 2026-06-18 — nhiều module hơn: Purchase/Finance/Ads/GWMS/Settlement/Tool)
import './loadEnv';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { openapiSpec } from './lib/openapi';

import chatRoutes from './routes/chat';
import erpRoutes from './routes/erp';
import dataRoutes from './routes/data';
import { errorHandler, notFound } from './middlewares/errorHandler';
import { startScheduler } from './jobs/scheduler';
import { startTelegramBot } from './lib/telegramBot';
import { providerInfo } from './services/llmProvider';
import { authEnabled, verifyCredentials, verifyToken, issueToken, tokenFromHeaders } from './lib/auth';
import { logger } from './lib/logger';

const app = express();
const PORT = process.env.PORT || 3001;

// ============ API Docs (Swagger UI) ============
// Đặt TRƯỚC helmet/auth/rate-limit: công khai + asset Swagger không bị CSP chặn.
// UI: GET /api/docs · JSON thô: GET /api/openapi.json
app.get('/api/openapi.json', (_req, res) => res.json(openapiSpec));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec, {
  customSiteTitle: 'HUSSIO ERP API',
  swaggerOptions: { persistAuthorization: true, docExpansion: 'none', tagsSorter: 'alpha' },
}));

// ============ Middlewares ============
app.use(helmet());
app.use(compression());
app.use(morgan('combined', {
  stream: { write: (msg) => logger.info(msg.trim()) },
}));

// CORS — allow configured frontend origin(s) + any localhost port in dev
const FRONTEND_ORIGINS = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow same-origin / server-to-server requests (no Origin header)
    if (!origin) return callback(null, true);
    // Explicitly configured production origins
    if (FRONTEND_ORIGINS.includes(origin)) return callback(null, true);
    // Any localhost / 127.0.0.1 / IP nội bộ LAN (192.168.x / 10.x / 172.16-31.x) — mọi cổng
    if (/^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(origin)) {
      return callback(null, true);
    }
    // Cloudflare dashboard — cần để gửi tunnel token về backend
    if (/^https:\/\/.*\.cloudflare\.com$/.test(origin)) return callback(null, true);
    // Cloudflare tunnel domains
    if (/^https:\/\/.*\.trycloudflare\.com$/.test(origin)) return callback(null, true);
    return callback(null, false);
  },
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.text({ limit: '10mb' })); // Cho phép body text/plain (dùng để nhận tunnel token)

// Rate limiting — tool nội bộ 1 người dùng, dashboard tự refresh nhiều call/phút
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 200, // 200 requests/phút (đủ cho auto-refresh + thao tác); chặn lạm dụng
  message: { success: false, error: 'Too many requests, please slow down.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Rate limit CHẶT cho đăng nhập — chống dò mật khẩu (brute-force)
const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10, // tối đa 10 lần thử/phút/IP
  message: { success: false, error: 'Quá nhiều lần đăng nhập. Vui lòng thử lại sau 1 phút.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// ============ Đăng nhập tài khoản (admin · ceo) ============
// 2 tài khoản cố định + mật khẩu (lib/auth.ts, cấu hình qua .env). Đăng nhập đúng
// → token ký HMAC; mọi request /api phải kèm token (header x-auth-token / Bearer).
// Bỏ qua: /status (cờ cấu hình), webhook (token riêng), /auth/login & /auth/check.
// ⚠️ Đổi AUTH_* cần khởi động lại backend (env chỉ đọc lúc khởi động).
const AUTH_ON = authEnabled();
const AUTH_SKIP = new Set(['/status', '/data/sheet-webhook', '/auth/login', '/auth/check']);
app.use('/api', (req, res, next) => {
  if (!AUTH_ON) return next();
  if (AUTH_SKIP.has(req.path)) return next();
  const token = tokenFromHeaders({ 'x-auth-token': req.header('x-auth-token'), authorization: req.header('authorization') });
  if (token && verifyToken(token)) return next();
  return res.status(401).json({ success: false, error: 'Cần đăng nhập', needLogin: true });
});

// ============ Routes ============
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'hussio-erp-agent-backend',
    timestamp: new Date().toISOString(),
  });
});

// GET /api/status — kiểm tra cấu hình tất cả API (không cần auth)
app.get('/api/status', (_req, res) => {
  const isPlaceholder = (v: string) =>
    !v || v.includes('ĐIỀN') || v.length < 8;

  const ai       = providerInfo();
  const qerpKey  = process.env.QERP_PARTNER_KEY  || '';
  const qerpCode = process.env.QERP_CUSTOMER_CODE || '';
  const tgToken  = process.env.TELEGRAM_BOT_TOKEN || '';
  const tgChat   = process.env.TELEGRAM_CHAT_ID || '';

  res.json({
    success: true,
    data: {
      claude:   { ok: ai.configured, label: ai.provider === 'claude' ? `Claude · ${ai.model}` : `Gemini (miễn phí) · ${ai.model}` },
      qerp:     { ok: !isPlaceholder(qerpKey) && !isPlaceholder(qerpCode),   label: 'Q-ERP / Glink WMS' },
      telegram: { ok: !isPlaceholder(tgToken) && !!tgChat,                   label: 'Telegram Bot' },
    },
  });
});

// POST /api/auth/login — đăng nhập bằng tài khoản + mật khẩu → token phiên
app.post('/api/auth/login', loginLimiter, (req, res) => {
  const { username, password } = (req.body || {}) as { username?: string; password?: string };
  const user = verifyCredentials(username || '', password || '');
  if (!user) {
    return res.status(401).json({ success: false, error: 'Sai tài khoản hoặc mật khẩu' });
  }
  const token = issueToken(user);
  logger.info(`[Auth] Đăng nhập: ${user.username} (${user.role})`);
  return res.json({ success: true, token, user });
});

// GET /api/auth/check — trạng thái cổng + phiên hiện tại (đọc token nếu có)
app.get('/api/auth/check', (req, res) => {
  if (!AUTH_ON) return res.json({ success: true, gate: false, authenticated: true });
  const token = tokenFromHeaders({ 'x-auth-token': req.header('x-auth-token'), authorization: req.header('authorization') });
  const user = token ? verifyToken(token) : null;
  return res.json({ success: true, gate: true, authenticated: !!user, user: user || undefined });
});

app.use('/api/chat', chatRoutes);
app.use('/api/erp', erpRoutes);
app.use('/api/data', dataRoutes);

// ============ Error Handlers ============
app.use(notFound);
app.use(errorHandler);

// ============ Start ============
app.listen(PORT, () => {
  logger.info(`🚀 HUSSIO ERP Agent Backend running on http://localhost:${PORT}`);
  logger.info(`📡 Claude Model: ${process.env.CLAUDE_MODEL || 'claude-sonnet-4-6'}`);
  logger.info(`🏪 ERP: ${process.env.QERP_BASE_URL}`);

  // Start cron jobs — tắt được trên máy dev (DISABLE_SCHEDULER=true) để không quét/gửi báo cáo trùng máy server
  if (process.env.DISABLE_SCHEDULER === 'true') {
    logger.warn('⏸️  Scheduler TẮT (DISABLE_SCHEDULER=true) — máy dev, không chạy cron quét/báo cáo');
  } else {
    startScheduler();
  }

  // Start Telegram bot polling — tắt được trên máy dev (DISABLE_TELEGRAM=true) để tránh xung đột 409 với bot máy server
  if (process.env.DISABLE_TELEGRAM === 'true') {
    logger.warn('⏸️  Telegram bot TẮT (DISABLE_TELEGRAM=true) — máy dev, tránh xung đột polling với máy server');
  } else {
    startTelegramBot();
  }
});

export default app;
