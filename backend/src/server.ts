import './loadEnv';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import chatRoutes from './routes/chat';
import erpRoutes from './routes/erp';
import dataRoutes from './routes/data';
import { errorHandler, notFound } from './middlewares/errorHandler';
import { startScheduler } from './jobs/scheduler';
import { startTelegramBot } from './lib/telegramBot';
import { providerInfo } from './services/llmProvider';
import { logger } from './lib/logger';

const app = express();
const PORT = process.env.PORT || 3001;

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

// ============ Khoá truy cập (opt-in) ============
// Đặt APP_ACCESS_CODE trong .env để bật. Trống = không khoá (mặc định).
// Yêu cầu header 'x-access-code' khớp; bỏ qua /status (chỉ là cờ cấu hình) & webhook (token riêng).
// ⚠️ Đổi APP_ACCESS_CODE cần khởi động lại backend (env chỉ đọc lúc khởi động).
const ACCESS_CODE = (process.env.APP_ACCESS_CODE || '').trim();
app.use('/api', (req, res, next) => {
  if (!ACCESS_CODE) return next();
  if (req.path === '/status' || req.path === '/data/sheet-webhook') return next();
  const code = (req.header('x-access-code') || (req.query.code as string) || '').trim();
  if (code && code === ACCESS_CODE) return next();
  return res.status(401).json({ success: false, error: 'Cần mã truy cập', needCode: true });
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

// Kiểm tra mã truy cập: nếu gate bật & code sai → middleware trên đã trả 401 trước khi tới đây
app.get('/api/auth/check', (_req, res) => {
  res.json({ success: true, gate: !!ACCESS_CODE });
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

  // Start cron jobs
  startScheduler();

  // Start Telegram bot polling (receives & responds to messages via Claude)
  startTelegramBot();
});

export default app;
