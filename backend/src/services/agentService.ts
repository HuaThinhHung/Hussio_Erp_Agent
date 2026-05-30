import Anthropic from '@anthropic-ai/sdk';
import { DATA_TOOLS, executeTool } from '../tools/dataTools';
import { STRATEGY_BRAIN } from './strategyBrain';
import { ChatMessage } from '../types';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const SYSTEM_PROMPT = `${STRATEGY_BRAIN}

=== NGUỒN DỮ LIỆU ===
Số liệu là DỮ LIỆU THẬT: tồn kho từ snapshot quét Q-ERP mỗi sáng (tốc độ bán 30N, số ngày bán còn lại, tuổi tồn, giá vốn, giá trị tồn) + doanh thu/chi phí đọc từ Google Sheet công ty. Hệ thống KHÔNG dùng API Q-ERP trả phí.

=== CÔNG CỤ LẤY SỐ LIỆU (gọi tool tương ứng TRƯỚC khi kết luận, đừng bịa) ===
- get_inventory_overview: Tổng quan kho — tổng SKU, giá trị tồn, vốn đọng + danh sách rút gọn bán chạy / cần nhập gấp / tồn đọng / hàng mới. Dùng khi hỏi tổng quan kho, hàng bán chạy, sắp hết, hàng ế.
- get_sku_stock(query): Tra tồn theo mã SKU hoặc tên (khớp một phần) + tổng gộp biến thể. Dùng khi hỏi "tồn mã 428-19 còn bao nhiêu?".
- get_purchase_advisory: Khuyến nghị NHẬP / XẢ tính bằng công thức (tốc độ bán + safety stock + lead time) + KPI vòng quay kho, vốn đọng. Dùng khi hỏi "nên nhập gì, bao nhiêu?", "mã nào nên xả?".
- get_revenue_pl: Doanh thu tháng hiện tại theo kênh + lời/lỗ tạm tính + xu hướng nhiều tháng (so cùng kỳ 2025). Dùng khi hỏi doanh thu, kênh nào hiệu quả, biên lợi nhuận, tháng tăng/giảm.

Hôm nay là: ${new Date().toLocaleDateString('vi-VN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`;

export async function runAgent(
  userMessage: string,
  history: ChatMessage[] = []
): Promise<{ reply: string; toolsUsed: string[] }> {
  const toolsUsed: string[] = [];

  // Build message history for Claude
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ];

  let currentMessages = [...messages];

  // Agentic loop — keeps going until Claude stops using tools
  while (true) {
    const response = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: DATA_TOOLS,
      messages: currentMessages,
    });

    logger.debug(`Claude response stop_reason: ${response.stop_reason}`);

    // If Claude is done (no more tool calls)
    if (response.stop_reason === 'end_turn') {
      const textContent = response.content.find((c) => c.type === 'text');
      const reply = textContent ? textContent.text : 'Xin lỗi, tôi không hiểu yêu cầu này.';
      return { reply, toolsUsed };
    }

    // Process tool calls
    if (response.stop_reason === 'tool_use') {
      const assistantMessage: Anthropic.MessageParam = {
        role: 'assistant',
        content: response.content,
      };
      currentMessages.push(assistantMessage);

      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === 'tool_use') {
          logger.info(`Claude calling tool: ${block.name}`);
          toolsUsed.push(block.name);

          const toolResult = await executeTool(
            block.name,
            block.input as Record<string, unknown>
          );

          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: toolResult,
          });
        }
      }

      // Feed tool results back to Claude
      currentMessages.push({
        role: 'user',
        content: toolResults,
      });
    } else {
      // Unexpected stop reason
      break;
    }
  }

  return { reply: 'Đã xảy ra lỗi trong quá trình xử lý.', toolsUsed };
}

// Streaming version for real-time responses
export async function* runAgentStream(
  userMessage: string,
  history: ChatMessage[] = []
): AsyncGenerator<{ type: 'text' | 'tool_start' | 'tool_end' | 'done'; data: string }> {
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: userMessage },
  ];

  let currentMessages = [...messages];

  while (true) {
    // Use non-streaming for tool loop, streaming only for final response
    const response = await anthropic.messages.create({
      model: process.env.CLAUDE_MODEL || 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: DATA_TOOLS,
      messages: currentMessages,
    });

    if (response.stop_reason === 'end_turn') {
      const textContent = response.content.find((c) => c.type === 'text');
      const text = textContent ? textContent.text : '';

      // Stream text word by word for UX
      const words = text.split(' ');
      for (const word of words) {
        yield { type: 'text', data: word + ' ' };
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
          toolResults.push({
            type: 'tool_result',
            tool_use_id: block.id,
            content: result,
          });
        }
      }

      currentMessages.push({ role: 'user', content: toolResults });
    } else {
      break;
    }
  }
}
