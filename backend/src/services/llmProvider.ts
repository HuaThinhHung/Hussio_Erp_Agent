/**
 * ============================================================
 * LLM Provider — Lớp trừu tượng chọn nhà cung cấp AI
 * ============================================================
 * Lật qua lại bằng biến môi trường AI_PROVIDER:
 *   - "gemini" (mặc định, FREE) → Google AI Studio (REST, không cần SDK)
 *   - "claude" → Anthropic (chất lượng cao nhất, cần credit)
 *
 * Hàm generateJson() dùng chung cho mọi skill cần đầu ra JSON
 * (Chiến Lược AI, Phân tích hằng ngày...).
 * ============================================================
 */
import axios from 'axios';
import Anthropic from '@anthropic-ai/sdk';
import { logger } from '../lib/logger';

export type AiProvider = 'gemini' | 'claude';

/** Nhà cung cấp đang bật (mặc định gemini = free) */
export function activeProvider(): AiProvider {
  return (process.env.AI_PROVIDER || 'gemini').toLowerCase() === 'claude' ? 'claude' : 'gemini';
}

// ─── Gemini (Google AI Studio — FREE) ─────────────────────

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

async function generateJsonGemini(system: string, user: string, maxTokens: number): Promise<string> {
  const key = process.env.GEMINI_API_KEY || '';
  if (!key) {
    throw new Error('Chưa cấu hình GEMINI_API_KEY. Lấy key MIỄN PHÍ tại aistudio.google.com (Get API key).');
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const generationConfig: Record<string, unknown> = {
    responseMimeType: 'application/json', // ép Gemini trả JSON hợp lệ
    maxOutputTokens:  maxTokens,
    temperature:      0.7,
  };
  // Model 2.5 có "thinking" — tắt để dồn token cho JSON (tránh cắt cụt → JSON lỗi) + nhanh hơn
  if (/2\.5/.test(GEMINI_MODEL)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  const body = {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig,
  };

  try {
    // Truyền key qua header x-goog-api-key — hợp cả key cũ (AIza...) lẫn key mới (AQ....)
    const res  = await axios.post(url, body, {
      timeout: 90_000,
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    });
    const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      const reason = res.data?.candidates?.[0]?.finishReason || 'không rõ';
      throw new Error(`Gemini không trả về nội dung (lý do: ${reason}).`);
    }
    return text;
  } catch (e) {
    const ax  = e as { response?: { data?: { error?: { message?: string } } }; message?: string };
    const msg = ax.response?.data?.error?.message || ax.message || 'Lỗi gọi Gemini';
    logger.error(`[LLM/Gemini] ${msg}`);
    throw new Error(`Gemini: ${msg}`);
  }
}

// ─── Claude (Anthropic — cần credit) ──────────────────────

const CLAUDE_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-6';
let _anthropic: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!_anthropic) _anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _anthropic;
}

async function generateJsonClaude(system: string, user: string, maxTokens: number): Promise<string> {
  const response = await anthropic().messages.create({
    model:      CLAUDE_MODEL,
    max_tokens: maxTokens,
    system,
    messages:   [{ role: 'user', content: user }],
  });
  return response.content[0]?.type === 'text' ? response.content[0].text : '';
}

// ─── Public API ───────────────────────────────────────────

/** Sinh đầu ra JSON từ system + user prompt (tự chọn provider) */
export async function generateJson(opts: {
  system: string;
  user: string;
  maxTokens?: number;
}): Promise<string> {
  const { system, user, maxTokens = 4096 } = opts;
  const provider = activeProvider();
  logger.info(`[LLM] generateJson qua provider: ${provider}`);
  return provider === 'claude'
    ? generateJsonClaude(system, user, maxTokens)
    : generateJsonGemini(system, user, maxTokens);
}

/** Sinh đầu ra plain-text (dùng cho chat, không ép JSON) */
export async function generateText(opts: {
  system: string;
  user: string;
  maxTokens?: number;
}): Promise<string> {
  const { system, user, maxTokens = 4096 } = opts;
  const provider = activeProvider();
  logger.info(`[LLM] generateText qua provider: ${provider}`);
  if (provider === 'claude') return generateJsonClaude(system, user, maxTokens);

  // Gemini — plain text (không set responseMimeType → default text/plain)
  const key = process.env.GEMINI_API_KEY || '';
  if (!key) throw new Error('Chưa cấu hình GEMINI_API_KEY.');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const generationConfig: Record<string, unknown> = { maxOutputTokens: maxTokens, temperature: 0.8 };
  if (/2\.5/.test(GEMINI_MODEL)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  const res = await axios.post(url, {
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig,
  }, { timeout: 90_000, headers: { 'x-goog-api-key': key } });

  const text = res.data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini không trả về nội dung.');
  return text;
}

/** Thông tin provider hiện tại (cho /api/status) */
export function providerInfo() {
  const provider = activeProvider();
  return {
    provider,
    model:     provider === 'claude' ? CLAUDE_MODEL : GEMINI_MODEL,
    configured: provider === 'claude' ? !!process.env.ANTHROPIC_API_KEY : !!process.env.GEMINI_API_KEY,
  };
}
