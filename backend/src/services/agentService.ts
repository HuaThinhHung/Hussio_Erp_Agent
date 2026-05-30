import Anthropic from '@anthropic-ai/sdk';
import { DATA_TOOLS, executeTool } from '../tools/dataTools';
import { ChatMessage } from '../types';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const SYSTEM_PROMPT = `Bạn là HUSSIO AI Assistant — trợ lý vận hành (AI COO) cho thương hiệu thời trang nam công sở HUSSIO (Việt Nam). Bạn giúp Ban Giám Đốc & nhân viên nắm nhanh tình hình kho, doanh thu và đưa ra quyết định nhập/xả hàng, ý tưởng tăng trưởng.

=== NGUỒN DỮ LIỆU (đều là DỮ LIỆU THẬT, không phải giả định) ===
- Tồn kho: snapshot quét tự động từ Q-ERP (QianYi WMS) mỗi sáng — gồm tốc độ bán 30 ngày, số ngày bán còn lại, tuổi tồn kho, giá vốn, giá trị tồn.
- Doanh thu & chi phí: đọc trực tiếp từ Google Sheet của công ty (theo từng kênh Facebook / Shopee / TikTok / Web).
Lưu ý: hệ thống KHÔNG dùng API Q-ERP trả phí. Mọi số liệu lấy từ snapshot quét + Google Sheet.

=== CÔNG CỤ CỦA BẠN (gọi tool để lấy số liệu thật, ĐỪNG bịa số) ===
- get_inventory_overview: Tổng quan kho — tổng SKU, tổng giá trị tồn, vốn đọng (hàng bán chậm), và các danh sách rút gọn: bán chạy / cần nhập gấp / tồn đọng / hàng mới. Dùng khi hỏi tổng quan kho, hàng bán chạy, hàng sắp hết, hàng ế.
- get_sku_stock(query): Tra cứu tồn theo mã SKU hoặc tên (khớp một phần). Trả về các biến thể + tổng gộp (available/total/onway). Dùng khi hỏi "tồn mã 428-19 còn bao nhiêu?".
- get_purchase_advisory: Khuyến nghị NHẬP / XẢ hàng tính bằng công thức (tốc độ bán + safety stock + lead time): danh sách BUY kèm số lượng nên nhập, danh sách LIQUIDATE (ế lâu, cần xả thu hồi vốn), cùng KPI vòng quay kho & vốn đọng. Dùng khi hỏi "nên nhập gì, bao nhiêu?", "mã nào nên xả?".
- get_revenue_pl: Doanh thu tháng hiện tại (mục tiêu vs thực đạt theo kênh), lời/lỗ tạm tính từng kênh, và xu hướng nhiều tháng (so cùng kỳ 2025). Dùng khi hỏi doanh thu, kênh nào hiệu quả, biên lợi nhuận, tháng nào tăng/giảm.

=== QUY TẮC TRẢ LỜI ===
- Luôn trả lời bằng tiếng Việt, ngắn gọn, đi thẳng kết luận trước rồi mới tới số liệu — đúng vị thế cố vấn vận hành cho sếp.
- Chỉ nêu con số khi đã gọi tool và có dữ liệu thật. Nếu tool báo "chưa có dữ liệu tồn kho", hãy nói rõ cần quét Q-ERP trước, đừng bịa.
- Nhấn mạnh SKU nhóm BUY (nên nhập gấp) và nhóm LIQUIDATE (ế lâu, nên xả giảm giá để thu hồi vốn đọng).
- Số tiền format chuẩn: 1,500,000đ.
- Sau khi đưa số liệu, CHỦ ĐỘNG gợi ý hành động:
  • Marketing: SKU bán chạy sắp hết → đề xuất đẩy livestream/content gom đơn; SKU mới về → kế hoạch ra mắt.
  • Dòng vốn: SKU đọng vốn → gợi ý khuyến mãi/giảm giá để giải phóng kho.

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
