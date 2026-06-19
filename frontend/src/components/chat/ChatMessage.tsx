'use client';

import { MouseEvent } from 'react';
import { Message } from '@/types';
import { cn, formatDate, getToolLabel } from '@/lib/utils';

// Brand-focused Markdown + product entity parser
function parseMessageContent(text: string): string {
  let html = text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br />');

  // Product SKU links: SP-001, HUSSIO-SHIRT, 449-1...
  html = html.replace(
    /\b(SP-\d+|HUSSIO-[A-Z0-9_-]+|SP\d{2,}|\d{3}-\d{1,2})\b/g,
    `<button class="chat-product-link inline-flex items-center text-[#ededf3] font-semibold hover:bg-[#272735] transition-colors bg-[#272735] border border-white/10 px-1.5 py-0.5 rounded text-xs" data-sku="$1">$1</button>`
  );

  return html;
}

interface ChatMessageProps {
  message: Message;
  onLinkClick?: (type: 'product', value: string) => void;
}

export default function ChatMessage({ message, onLinkClick }: ChatMessageProps) {
  const isUser = message.role === 'user';

  const handleBubbleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!onLinkClick) return;
    const target = e.target as HTMLElement;
    const button = target.closest('button');
    if (!button) return;

    if (button.classList.contains('chat-product-link')) {
      const sku = button.getAttribute('data-sku');
      if (sku) onLinkClick('product', sku);
    }
  };

  return (
    <div className={cn('flex gap-3 message-enter', isUser ? 'justify-end' : 'justify-start')}>
      {/* AI Avatar */}
      {!isUser && (
        <div className="w-8 h-8 bg-[#5266eb] text-white rounded-md flex items-center justify-center flex-shrink-0 mt-1">
          <span className="text-[13px] font-bold font-display">H</span>
        </div>
      )}

      <div className={cn('max-w-[85%] md:max-w-[80%] flex flex-col gap-1', isUser ? 'items-end' : 'items-start')}>
        {/* Tool usage indicators */}
        {!isUser && message.toolsUsed && message.toolsUsed.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-1 animate-fade-in">
            {message.toolsUsed.map((tool) => (
              <span
                key={tool}
                className="text-[12px] bg-[#272735] border border-white/10 text-[#c3c3cc] px-2 py-0.5 rounded-full flex items-center gap-1 font-medium"
              >
                <span className="inline-block w-1.5 h-1.5 bg-emerald-400 rounded-full" />
                {getToolLabel(tool)}
              </span>
            ))}
          </div>
        )}

        {/* Message bubble */}
        <div
          onClick={handleBubbleClick}
          className={cn(
            'px-4 py-3 rounded-lg text-sm leading-relaxed transition-all',
            isUser
              ? 'bg-[#5266eb] text-white font-medium rounded-tr-sm'
              : 'bg-[#1e1e2a] border border-white/10 text-[#ededf3] rounded-tl-sm prose-hussio shadow-[0_10px_30px_rgba(0,0,0,.35)]'
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose-hussio" dangerouslySetInnerHTML={{ __html: parseMessageContent(message.content) }} />
          )}

          {message.isStreaming && (
            <span className="inline-block w-1.5 h-4 bg-[#5266eb] ml-1 cursor-blink align-middle" />
          )}
        </div>

        {/* Timestamp */}
        <span className="text-[11px] text-[#c3c3cc] px-1 font-medium mt-0.5">
          {formatDate(message.timestamp)}
        </span>
      </div>

      {/* User avatar */}
      {isUser && (
        <div className="w-8 h-8 bg-[#272735] border border-white/10 text-[#ededf3] rounded-md flex items-center justify-center flex-shrink-0 mt-1">
          <span className="text-[12px] font-bold">U</span>
        </div>
      )}
    </div>
  );
}
