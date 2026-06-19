'use client';

import { useState, useRef, KeyboardEvent } from 'react';
import { Send, Square } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

interface ChatInputProps {
  onSend: (message: string) => void;
  isLoading: boolean;
  onStop?: () => void;
}

const QUICK_PROMPTS = [
  'Mã nào sắp hết cần nhập gấp?',
  'Doanh thu các kênh tháng này thế nào?',
  'Vốn đọng đang nằm ở mã nào?',
  'Có bất thường gì so với mọi khi không?',
  'Nên xả mã nào để giải phóng vốn?',
];

export default function ChatInput({ onSend, isLoading, onStop }: ChatInputProps) {
  const [input, setInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    if (input.trim() && !isLoading) {
      onSend(input.trim());
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = () => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = Math.min(el.scrollHeight, 160) + 'px';
    }
  };

  return (
    <div className="border-t border-white/10 bg-[#1e1e2a] p-4 space-y-3 relative z-10">
      {/* Quick Prompts Chips */}
      <div className="flex gap-2 overflow-x-auto pb-1.5 scrollbar-hide">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            onClick={() => onSend(prompt)}
            disabled={isLoading}
            className="flex-shrink-0 text-[13px] font-medium bg-[#272735] hover:bg-[#272735] border border-white/10 hover:border-white/15 text-[#c3c3cc] hover:text-[#ededf3] px-3.5 py-1.5 rounded-full transition-all duration-200 disabled:opacity-40"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Input Outer Shell */}
      <div className="flex gap-3 items-end bg-[#272735] border border-white/10 rounded-lg px-4 py-3 focus-within:border-[#5266eb] focus-within:ring-2 focus-within:ring-[#5266eb]/30 transition-all duration-200">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onInput={handleInput}
          onKeyDown={handleKeyDown}
          placeholder="Hỏi về tồn kho, doanh thu, gợi ý nhập/xả… (Enter để gửi)"
          aria-label="Nhập câu hỏi cho trợ lý AI"
          rows={1}
          className="flex-1 bg-transparent text-[#ededf3] placeholder-[#70707d] resize-none outline-none text-sm leading-relaxed"
          style={{ minHeight: '24px', maxHeight: '120px' }}
        />

        {isLoading ? (
          <button
            onClick={onStop}
            className="flex-shrink-0 w-8 h-8 bg-[#272735] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/40 text-rose-400 rounded-md flex items-center justify-center transition-all duration-200"
            title="Dừng xử lý"
            aria-label="Dừng xử lý"
          >
            <Square strokeWidth={2} className="w-3 h-3 fill-current" />
          </button>
        ) : (
          <button
            onClick={handleSend}
            disabled={!input.trim()}
            className={cn(
              'flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center transition-all duration-200',
              input.trim()
                ? 'bg-[#5266eb] hover:brightness-110 text-white'
                : 'bg-[#272735] text-[#70707d] cursor-not-allowed border border-white/10'
            )}
            title="Gửi câu hỏi"
            aria-label="Gửi câu hỏi"
          >
            <Send strokeWidth={2} className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="flex justify-between items-center text-[11px] text-[#70707d] px-1 pt-1">
        <span>Trợ lý AI nội bộ HUSSIO</span>
        <span>HUSSIO ERP Agent</span>
      </div>
    </div>
  );
}
