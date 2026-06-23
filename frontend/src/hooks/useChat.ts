'use client';

import { useState, useCallback, useRef } from 'react';
import { Message } from '@/types';
import { sendMessage } from '@/lib/api';
import { generateId } from '@/lib/utils';
import { tryBotAnswer } from '@/lib/botKnowledge';

/** Map raw backend/API errors to friendly Vietnamese messages (markdown-aware). */
function friendlyChatError(raw: string): string {
  const r = raw.toLowerCase();
  if (r.includes('cần đăng nhập') || r.includes('needlogin') || r.includes('phiên đăng nhập')) {
    return '🔒 **Phiên đăng nhập đã hết hạn.** Trang sẽ tải lại để bạn đăng nhập lại.';
  }
  if (
    r.includes('invalid x-api-key') || r.includes('authentication_error') || r.includes('401') ||
    r.includes('could not resolve authentication') || r.includes('apikey or authtoken')
  ) {
    return '🔑 **Khóa API Claude chưa được cấu hình hoặc không hợp lệ.**\n\nĐặt `ANTHROPIC_API_KEY` hợp lệ trong `backend/.env` (tạo key tại console.anthropic.com → Settings → API Keys) rồi khởi động lại backend.';
  }
  if (r.includes('credit') || r.includes('billing') || r.includes('insufficient')) {
    return '💳 **Tài khoản Claude đã hết credit.** Vui lòng nạp thêm tại console.anthropic.com → Billing.';
  }
  if (r.includes('429') || r.includes('rate_limit') || r.includes('rate limit')) {
    return '⏳ Hệ thống đang nhận quá nhiều yêu cầu. Vui lòng thử lại sau giây lát.';
  }
  if (r.includes('failed to fetch') || r.includes('networkerror') || r.includes('econnrefused') || r.trim() === '') {
    return '🔌 **Không kết nối được backend.** Kiểm tra server đang chạy ở cổng 3001 (`cd backend && npm run dev`).';
  }
  if (r.includes('overloaded') || r.includes('500') || r.includes('529')) {
    return '⚠️ Máy chủ AI đang quá tải. Vui lòng thử lại sau ít phút.';
  }
  console.error('[chat] lỗi thô:', raw);
  return '⚠️ Có lỗi khi xử lý câu hỏi. Vui lòng thử lại; nếu vẫn lỗi, liên hệ quản trị viên.';
}

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Xin chào! Tôi là **HUSSIO AI Assistant** — trợ lý phân tích kho & doanh thu.\n\nTôi có thể giúp bạn:\n- Xem **tồn kho** & SKU sắp hết\n- Gợi ý **nên nhập / nên xả** mã nào\n- Đọc **doanh thu, lời/lỗ** theo từng kênh\n- Chẩn đoán **bất thường** & việc cần làm hôm nay\n\nBạn cần hỗ trợ gì?',
      timestamp: new Date(),
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  // Mỗi lượt gửi có 1 id; "Dừng" hoặc gửi câu mới tăng id để BỎ kết quả đang chờ
  // → chặn tin nhắn "ma" hiện sau khi đã dừng (nút Dừng trước đây vô tác dụng).
  const runIdRef = useRef(0);

  const sendUserMessage = useCallback(async (content: string) => {
    if (!content.trim() || isLoading) return;

    const myRun = ++runIdRef.current;   // id của lượt gửi này (để phát hiện đã bị Dừng)

    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    // 1) BOT TRẢ LỜI SẴN (rule-based) — trả lời tức thì, KHÔNG gọi AI.
    //    Khớp câu hỏi thường gặp (chào hỏi, tồn kho, doanh thu, mã sắp hết…)
    //    → lấy số từ /api/data/* miễn phí. Không khớp → fallback sang AI bên dưới.
    let canned: string | null = null;
    try { canned = await tryBotAnswer(content); } catch { canned = null; }
    if (runIdRef.current !== myRun) return;   // đã bấm Dừng → bỏ kết quả lượt này
    if (canned) {
      const botMsg: Message = {
        id: generateId(),
        role: 'assistant',
        content: canned,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, botMsg]);
      setIsLoading(false);
      return;
    }

    // 2) Không có câu trả lời sẵn → hỏi AI (Gemini/Claude) như cũ.
    try {
      const response = await sendMessage(content, conversationId);
      if (runIdRef.current !== myRun) return;   // đã bấm Dừng → không thêm phản hồi cũ

      if (response.success && response.data) {
        if (!conversationId) setConversationId(response.data.conversationId);

        const assistantMsg: Message = {
          id: generateId(),
          role: 'assistant',
          content: response.data.reply,
          timestamp: new Date(),
          toolsUsed: response.data.toolsUsed,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } else {
        throw new Error(response.error || 'Unknown error');
      }
    } catch (error) {
      if (runIdRef.current !== myRun) return;   // đã bấm Dừng → không hiện lỗi của lượt cũ
      const errMsg: Message = {
        id: generateId(),
        role: 'assistant',
        content: friendlyChatError(error instanceof Error ? error.message : ''),
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      if (runIdRef.current === myRun) setIsLoading(false);
    }
  }, [isLoading, conversationId]);

  const clearChat = useCallback(() => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'Cuộc trò chuyện đã được xoá. Tôi có thể giúp gì cho bạn?',
        timestamp: new Date(),
      },
    ]);
    setConversationId(undefined);
  }, []);

  const stopGeneration = useCallback(() => {
    runIdRef.current++;          // vô hiệu hoá lượt đang chờ → bỏ tin nhắn "ma" sau khi dừng
    setIsLoading(false);
  }, []);

  return {
    messages,
    isLoading,
    conversationId,
    sendUserMessage,
    clearChat,
    stopGeneration,
  };
}
