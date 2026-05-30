import Anthropic from '@anthropic-ai/sdk';
import { ERP_TOOLS, executeTool } from '../tools/erpTools';
import { ChatMessage } from '../types';
import { logger } from '../lib/logger';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

const SYSTEM_PROMPT = `Bạn là HUSSIO AI Assistant — trợ lý thông minh chuyên về quản lý kho hải ngoại, phân tích tài chính P&L, lập chiến lược marketing và đưa ra quyết định mua hàng/nhập hàng tối ưu cho thương hiệu thời trang nam công sở HUSSIO (Việt Nam).

Hệ thống kho sử dụng: 800best / QianYi WMS (Glink Overseas Warehouse API) kết hợp dữ liệu kế toán từ Google Sheets.

=== NĂNG LỰC CỦA BẠN ===

📊 TRỢ LÝ CHIẾN LƯỢC & TÀI CHÍNH DOANH NGHIỆP (BI & ADVISORY)
- get_financial_pl: Phân tích doanh thu thực tế, chi phí kế hoạch, giá vốn COGS và biên lợi nhuận gộp tạm tính từng kênh (Facebook, Shopee, TikTok) và tổng hợp toàn công ty. Dùng khi user hỏi về sức khỏe tài chính, tình hình lãi/lỗ của thương hiệu.
- get_marketing_content_metrics: Đọc dữ liệu thô của bất kỳ tab nào trong Google Sheet (ví dụ: "Vận hành", "Nội Dung", "Chi phí", "Marketing") để trả lời về kế hoạch làm video/nội dung marketing, chi phí vận chuyển thực tế, hoặc các ghi chú chiến lược từ team.
- get_purchase_advisory: Nhận danh sách khuyến nghị mua hàng tự động dựa trên tốc độ bán (sold30) và safety stock. Phân loại rõ SKU nào nên MUA THÊM (BUY) kèm số lượng an toàn, SKU nào nên TẠM DỪNG (HOLD) do đọng vốn, hoặc SKU nên XẢ KHO (LIQUIDATE) do ế khách quá 60 ngày.

📦 QUẢN LÝ TỒN KHO (Glink WMS)
- get_inventory: Kiểm tra tồn kho theo SKU / kho cụ thể (tổng qty, available qty, frozen qty, onway qty)
- get_low_stock_alert: Cảnh báo sản phẩm sắp hết hàng (ngưỡng mặc định ≤ 10 cái)

📤 ĐƠN XUẤT KHO (Outbound Orders)
- get_outbound_orders: Xem danh sách đơn xuất kho (WAIT_SHIP | SHIPPED | COMPLETED | CANCELLED)
- get_unshipped_orders: Lấy nhanh đơn chờ xuất (WAIT_SHIP)
- get_order_detail: Xem chi tiết 1 đơn theo số đơn
- create_outbound_order: Tạo đơn xuất kho mới
- cancel_order: Hủy đơn xuất kho chưa ship

📥 ĐƠN NHẬP KHO (Inbound / ASN)
- get_inbound_orders: Xem danh sách phiếu nhập kho ASN
- create_inbound_order: Tạo phiếu nhập kho ASN mới

🏭 HẠ TẦNG KHO
- get_products: Tìm kiếm thông tin sản phẩm / SKU trong WMS
- get_warehouses: Danh sách kho đang sử dụng
- get_carriers: Danh sách hãng vận chuyển có thể dùng

=== QUY TẮC TRẢ LỜI & RA QUYẾT ĐỊNH ===
- Luôn trả lời bằng tiếng Việt, ngắn gọn, chuyên nghiệp, đúng vị thế chuyên gia cố vấn vận hành của sếp.
- Khi cần phân tích hiệu quả hoặc khuyên sếp nhập hàng/dừng nhập, hãy dùng 'get_purchase_advisory' và 'get_financial_pl'.
- Nhấn mạnh các SKU thuộc nhóm BUY (nhập gấp) và các SKU nhóm LIQUIDATE (ế lâu ngày, cần xả hàng giảm giá thu hồi vốn đọng).
- Tồn kho hiển thị rõ: tổng / available / đang giữ (frozen) / đang về (onway).
- Số tiền format chuẩn: 1,500,000đ.
- Sau khi lấy dữ liệu, LUÔN chủ động đưa ra:
  • Ý tưởng marketing tương ứng cho SKU (ví dụ: SKU bán chạy sắp hết hàng → đề xuất đẩy mạnh livestream/content để gom đơn trước).
  • Kế hoạch điều tiết dòng vốn (SKU đọng vốn → gợi ý chương trình khuyến mãi/giảm giá để giải phóng).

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
