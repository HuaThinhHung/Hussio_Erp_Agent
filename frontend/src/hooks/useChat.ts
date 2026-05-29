'use client';

import { useState, useCallback, useRef } from 'react';
import { Message } from '@/types';
import { sendMessage } from '@/lib/api';
import { generateId } from '@/lib/utils';

/** Map raw backend/API errors to friendly Vietnamese messages (markdown-aware). */
function friendlyChatError(raw: string): string {
  const r = raw.toLowerCase();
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
  return `❌ Đã xảy ra lỗi: ${raw}`;
}

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Xin chào! Tôi là **HUSSIO AI Assistant** — trợ lý vận hành kho Q-ERP.\n\nTôi có thể giúp bạn:\n- Kiểm tra **tồn kho** & SKU sắp hết\n- Theo dõi **đơn xuất kho** (WAIT_SHIP)\n- Quản lý **đơn nhập kho ASN**\n- Lập **báo cáo vận hành** & gửi Telegram\n\nBạn cần hỗ trợ gì?',
      timestamp: new Date(),
    },
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const abortRef = useRef<(() => void) | null>(null);

  const sendUserMessage = useCallback(async (content: string) => {
    if (!content.trim() || isLoading) return;

    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    try {
      const response = await sendMessage(content, conversationId);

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
      const errMsg: Message = {
        id: generateId(),
        role: 'assistant',
        content: friendlyChatError(error instanceof Error ? error.message : ''),
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsLoading(false);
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
    abortRef.current?.();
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
