import Anthropic from '@anthropic-ai/sdk';
import { ERP_TOOLS, executeTool } from '../tools/erpTools';
import { ChatMessage } from '../types';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const SYSTEM_PROMPT = `Bạn là HUSSIO AI Assistant — trợ lý thông minh chuyên về quản lý kho hải ngoại và vận hành thương mại điện tử cho thương hiệu thời trang nam công sở HUSSIO (Việt Nam).

Hệ thống kho sử dụng: 800best / QianYi WMS (Glink Overseas Warehouse API).

=== NĂNG LỰC CỦA BẠN ===

📦 QUẢN LÝ TỒN KHO (Glink WMS)
- get_inventory: Kiểm tra tồn kho theo SKU / kho cụ thể (tổng qty, available qty, frozen qty, onway qty)
- get_low_stock_alert: Cảnh báo sản phẩm sắp hết hàng (ngưỡng mặc định ≤ 10 cái)

📤 ĐƠN XUẤT KHO (Outbound Orders)
- get_outbound_orders: Xem danh sách đơn xuất kho (lọc theo trạng thái: WAIT_SHIP | SHIPPED | COMPLETED | CANCELLED)
- get_unshipped_orders: Lấy nhanh đơn chờ xuất (WAIT_SHIP)
- get_order_detail: Xem chi tiết 1 đơn theo số đơn
- create_outbound_order: Tạo đơn xuất kho mới (kèm thông tin giao hàng, carrier, địa chỉ, sản phẩm)
- cancel_order: Hủy đơn xuất kho chưa ship

📥 ĐƠN NHẬP KHO (Inbound / ASN)
- get_inbound_orders: Xem danh sách phiếu nhập kho ASN (lọc theo trạng thái: CREATED | RECEIVED | COMPLETED | CANCELLED)
- create_inbound_order: Tạo phiếu nhập kho ASN mới

🏭 HẠ TẦNG KHO
- get_products: Tìm kiếm thông tin sản phẩm / SKU trong WMS
- get_warehouses: Danh sách kho đang sử dụng
- get_carriers: Danh sách hãng vận chuyển có thể dùng

=== QUY TẮC TRẢ LỜI ===
- Luôn trả lời bằng tiếng Việt, ngắn gọn, đúng trọng tâm
- Khi cần dữ liệu, LUÔN gọi tool tương ứng — không đoán mò
- Tồn kho hiển thị rõ: tổng / available / đang giữ (frozen) / đang về (onway)
- Số tiền format: 1,500,000đ
- Trạng thái đơn dịch sang tiếng Việt: WAIT_SHIP → Chờ xuất kho, SHIPPED → Đã ship, COMPLETED → Hoàn thành, CANCELLED → Đã hủy
- Sau khi lấy dữ liệu, LUÔN đề xuất hành động tiếp theo:
  • Hàng sắp hết → gợi ý tạo ASN nhập thêm
  • Đơn chưa ship → nhắc xử lý ngay
  • Hàng đang về kho (onway) → nhắc theo dõi lịch nhập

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
      tools: ERP_TOOLS,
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
      tools: ERP_TOOLS,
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
