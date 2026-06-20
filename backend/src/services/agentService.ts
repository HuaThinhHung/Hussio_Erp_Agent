import Anthropic from '@anthropic-ai/sdk';
import { DATA_TOOLS, executeTool } from '../tools/dataTools';
import { STRATEGY_BRAIN } from './strategyBrain';
import { activeProvider, generateText } from './llmProvider';
import { ChatMessage } from '../types';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const TODAY = () => new Date().toLocaleDateString('vi-VN', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
});

const SYSTEM_PROMPT = () => `${STRATEGY_BRAIN}

=== NGUỒN DỮ LIỆU ===
Số liệu là DỮ LIỆU THẬT: tồn kho từ snapshot quét Q-ERP mỗi sáng (tốc độ bán 30N, số ngày bán còn lại, tuổi tồn, giá vốn, giá trị tồn) + doanh thu/chi phí đọc từ Google Sheet công ty.

=== CÔNG CỤ LẤY SỐ LIỆU (gọi tool tương ứng TRƯỚC khi kết luận, đừng bịa) ===
- get_business_overview: Tổng quan KD realtime từ Q-ERP console — doanh số hôm nay/hôm qua, lãi gộp & tỷ suất, so cùng kỳ, chi phí ads & ROAS, tổng tồn, tồn đọng, xếp hạng shop.
- get_inventory_overview: Tổng quan kho — tổng SKU, giá trị tồn, vốn đọng + danh sách bán chạy / cần nhập / tồn đọng / hàng mới.
- get_sku_stock(query): Tra tồn theo mã SKU hoặc tên (khớp một phần).
- get_purchase_advisory: Khuyến nghị NHẬP / XẢ tính bằng công thức + KPI vòng quay kho.
- get_revenue_pl: Doanh thu tháng + lời/lỗ theo kênh + xu hướng nhiều tháng.
- detect_anomalies: Bất thường so lịch sử (vốn đọng tăng vọt, SKU sắp cháy, doanh thu/ngày tụt…) — dùng để chẩn đoán "vì sao".
- get_history_trend(days): Xu hướng KPI kho + doanh thu theo ngày (tăng/giảm theo thời gian).
- simulate_purchase(query, qty, leadDays?): Mô phỏng what-if "nếu nhập X cái mã Y" — kịp trước cháy hàng?, cần bao nhiêu vốn, trữ đủ mấy ngày.
- get_channel_dashboard(channel): Số liệu 1 kênh (web/shopee/tiktok/facebook) tháng hiện tại — mục tiêu vs thực đạt + chỉ số riêng kênh.
- get_outcome_review: Đối chiếu khuyến nghị/bất thường brain TRƯỚC ĐÂY với thực tế giờ (đã cải thiện chưa) — dùng khi hỏi "lần trước khuyên có hiệu quả không".

Hôm nay là: ${TODAY()}`;

// ─── CLAUDE path — tool-use loop ────────────────────────────

async function runAgentClaude(
  userMessage: string,
  history: ChatMessage[]
): Promise<{ reply: string; toolsUsed: string[] }> {
  const toolsUsed: string[] = [];
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    { role: 'user', content: userMessage },
  ];
  let currentMessages = [...messages];

  while (true) {
    const response = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT(),
      tools: DATA_TOOLS,
      messages: currentMessages,
    });
    logger.debug(`Claude stop_reason: ${response.stop_reason}`);

    if (response.stop_reason === 'end_turn') {
      const text = response.content.find((c) => c.type === 'text');
      return { reply: text ? text.text : 'Xin lỗi, tôi không hiểu yêu cầu này.', toolsUsed };
    }
    if (response.stop_reason === 'tool_use') {
      currentMessages.push({ role: 'assistant', content: response.content });
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type === 'tool_use') {
          logger.info(`Claude calling tool: ${block.name}`);
          toolsUsed.push(block.name);
          const result = await executeTool(block.name, block.input as Record<string, unknown>);
          toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: result });
        }
      }
      currentMessages.push({ role: 'user', content: toolResults });
    } else break;
  }
  return { reply: 'Đã xảy ra lỗi trong quá trình xử lý.', toolsUsed };
}

// ─── GEMINI path — one-shot với full context ─────────────────

async function runAgentGemini(
  userMessage: string,
  history: ChatMessage[]
): Promise<{ reply: string; toolsUsed: string[] }> {
  // Gọi tất cả 4 tool upfront để lấy dữ liệu làm context
  const toolsUsed: string[] = [];
  const toolCtx: string[] = [];

  // Phát hiện SỚM câu hỏi hỏi riêng 1 KÊNH/WEBSITE → chỉ nạp data kênh đó, bỏ
  // tồn kho + gợi ý nhập/xả gây nhiễu (Gemini-flash dễ bị các mục "to" lấn át).
  const norm = userMessage.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');
  const channel = /shopee/.test(norm) ? 'shopee'
    : /tiktok|tik tok/.test(norm) ? 'tiktok'
    : /facebook|\bfb\b/.test(norm) ? 'facebook'
    : /website|\bweb\b|traffic|luot truy cap|chuyen doi|\bcr\b/.test(norm) ? 'web' : '';
  const channelFocus = !!channel;

  try {
    const biz = await executeTool('get_business_overview', {});
    toolCtx.push('=== TỔNG QUAN KINH DOANH (Q-ERP console) ===\n' + biz);
    toolsUsed.push('get_business_overview');
  } catch { /* optional — có thể chưa quét console */ }

  if (!channelFocus) {
    try {
      const inv = await executeTool('get_inventory_overview', {});
      toolCtx.push('=== TỒN KHO ===\n' + inv);
      toolsUsed.push('get_inventory_overview');
    } catch { toolCtx.push('=== TỒN KHO: không lấy được ==='); }
  }

  try {
    const rev = await executeTool('get_revenue_pl', {});
    toolCtx.push('=== DOANH THU & LỢI NHUẬN ===\n' + rev);
    toolsUsed.push('get_revenue_pl');
  } catch { toolCtx.push('=== DOANH THU: không lấy được ==='); }

  if (!channelFocus) {
    try {
      const adv = await executeTool('get_purchase_advisory', {});
      toolCtx.push('=== GỢI Ý NHẬP/XẢ ===\n' + adv);
      toolsUsed.push('get_purchase_advisory');
    } catch { /* optional */ }

    try {
      const ano = await executeTool('detect_anomalies', {});
      toolCtx.push('=== BẤT THƯỜNG (so lịch sử) ===\n' + ano);
      toolsUsed.push('detect_anomalies');
    } catch { /* optional — có thể chưa đủ lịch sử */ }
  }

  // Nếu câu hỏi có mã sản phẩm, tra thêm
  const skuMatch = userMessage.match(/\b(\d{3,4}(?:-\d+)?)\b/);
  if (skuMatch) {
    try {
      const sku = await executeTool('get_sku_stock', { query: skuMatch[1] });
      toolCtx.push(`=== TỒN KHO MÃ "${skuMatch[1]}" ===\n` + sku);
      toolsUsed.push('get_sku_stock');
    } catch { /* optional */ }
  }

  // (channel đã được phát hiện ở đầu hàm) — nạp data kênh đó với đầy đủ thông số.
  let focusNote = '';
  if (channel) {
    try {
      const d = await executeTool('get_channel_dashboard', { channel });
      toolCtx.push(`=== KÊNH ${channel.toUpperCase()} (THÔNG SỐ ĐẦY ĐỦ, tháng này) ===\n` + d);
      toolsUsed.push('get_channel_dashboard');
      focusNote = `⚠️ TRỌNG TÂM: câu hỏi hỏi riêng về KÊNH ${channel.toUpperCase()}${channel === 'web' ? ' (WEBSITE — doanh thu vs mục tiêu, LƯỢT TRUY CẬP/traffic, TỈ LỆ CHUYỂN ĐỔI CR%, chi phí ads, ngày bán tốt/kém nhất, 7 ngày gần nhất, so nhiều tháng)' : ''}. Trả lời BÁM SÁT số ở mục "=== KÊNH ${channel.toUpperCase()} ==="; nêu ĐÚNG các thông số được hỏi. TUYỆT ĐỐI đừng lái sang tồn kho / danh sách hàng bán chạy trong kho, trừ khi sếp hỏi rõ.`;
    } catch { /* optional */ }
  }

  if (/xu huong|lich su|theo ngay|tang giam|bien dong|gan day|may ngay|tuan qua/.test(norm)) {
    try {
      const t = await executeTool('get_history_trend', {});
      toolCtx.push('=== XU HƯỚNG THEO NGÀY ===\n' + t);
      toolsUsed.push('get_history_trend');
    } catch { /* optional */ }
  }

  if (/lan truoc|truoc day|hieu qua|cai thien|ket qua|da khuyen|theo doi/.test(norm)) {
    try {
      const o = await executeTool('get_outcome_review', {});
      toolCtx.push('=== ĐỐI CHIẾU KHUYẾN NGHỊ TRƯỚC ↔ HIỆN TẠI ===\n' + o);
      toolsUsed.push('get_outcome_review');
    } catch { /* optional */ }
  }

  // Lịch sử chat gần nhất (tối đa 6 tin)
  const recentHistory = history.slice(-6).map((m) =>
    `[${m.role === 'user' ? 'Người dùng' : 'Trợ lý'}]: ${m.content}`
  ).join('\n');

  const user = [
    toolCtx.join('\n\n'),
    recentHistory ? `\n=== LỊCH SỬ CHAT GẦN NHẤT ===\n${recentHistory}` : '',
    `\n=== CÂU HỎI MỚI ===\n${userMessage}`,
    focusNote ? `\n${focusNote}` : '',
  ].join('');

  const reply = await generateText({ system: SYSTEM_PROMPT(), user, maxTokens: 2048 });
  return { reply, toolsUsed };
}

// ─── Public API ───────────────────────────────────────────────

export async function runAgent(
  userMessage: string,
  history: ChatMessage[] = []
): Promise<{ reply: string; toolsUsed: string[] }> {
  if (activeProvider() === 'gemini') return runAgentGemini(userMessage, history);
  return runAgentClaude(userMessage, history);
}

// Streaming — Claude dùng real streaming, Gemini fake-stream (word-by-word)
export async function* runAgentStream(
  userMessage: string,
  history: ChatMessage[] = []
): AsyncGenerator<{ type: 'text' | 'tool_start' | 'tool_end' | 'done'; data: string }> {
  if (activeProvider() === 'gemini') {
    // Gemini: gọi one-shot rồi fake-stream
    yield { type: 'tool_start', data: 'get_inventory_overview' };
    const { reply } = await runAgentGemini(userMessage, history);
    yield { type: 'tool_end', data: 'get_data' };
    for (const word of reply.split(' ')) {
      yield { type: 'text', data: word + ' ' };
      await new Promise((r) => setTimeout(r, 18));
    }
    yield { type: 'done', data: '' };
    return;
  }

  // Claude: tool-use loop + stream cuối
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
    { role: 'user', content: userMessage },
  ];
  let currentMessages = [...messages];

  while (true) {
    const response = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT(),
      tools: DATA_TOOLS,
      messages: currentMessages,
    });

    if (response.stop_reason === 'end_turn') {
      const text = response.content.find((c) => c.type === 'text');
      const words = (text?.text ?? '').split(' ');
      for (const w of words) {
        yield { type: 'text', data: w + ' ' };
        await new Promise((r) => setTimeout(r, 20));
      }
      yield { type: 'done', data: '' };
      break;
    }
    if (response.stop_reason === 'tool_use') {
      currentMessages.push({ role: 'assistant', content: response.content });
      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of response.content) {
        if (block.type === 'tool_use') {
          yield { type: 'tool_start', data: block.name };
          const result = await executeTool(block.name, block.input as Record<string, unknown>);
          yield { type: 'tool_end', data: block.name };
          toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: result });
        }
      }
      currentMessages.push({ role: 'user', content: toolResults });
    } else break;
  }
}
