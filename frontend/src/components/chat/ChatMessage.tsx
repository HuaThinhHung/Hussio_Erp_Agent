'use client';

import { MouseEvent } from 'react';
import { Message } from '@/types';
import { cn, formatDate, getToolLabel } from '@/lib/utils';

// Brand-focused Markdown + WMS entity parser
function parseMessageContent(text: string): string {
  let html = text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br />');

  // Product SKU links: SP-001, HUSSIO-SHIRT, 449-1...
  html = html.replace(
    /\b(SP-\d+|HUSSIO-[A-Z0-9_-]+|SP\d{2,}|\d{3}-\d{1,2})\b/g,
    `<button class="chat-product-link inline-flex items-center text-navy-800 font-semibold hover:bg-navy-100 transition-colors bg-navy-50 border border-navy-200 px-1.5 py-0.5 rounded text-xs" data-sku="$1">$1</button>`
  );

  // Outbound Order links: ORD-17274020
  html = html.replace(
    /\b(ORD-\d+|ORD\d{4,})\b/g,
    `<button class="chat-order-link inline-flex items-center text-blue-700 font-semibold hover:bg-blue-100 transition-colors bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded text-xs" data-order="$1">$1</button>`
  );

  // Inbound ASN links: ASN-20240901
  html = html.replace(
    /\b(ASN-\d+|ASN\d{4,})\b/g,
    `<button class="chat-asn-link inline-flex items-center text-amber-700 font-semibold hover:bg-amber-100 transition-colors bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded text-xs" data-asn="$1">$1</button>`
  );

  return html;
}

interface ChatMessageProps {
  message: Message;
  onLinkClick?: (type: 'product' | 'order' | 'asn', value: string) => void;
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
    } else if (button.classList.contains('chat-order-link')) {
      const order = button.getAttribute('data-order');
      if (order) onLinkClick('order', order);
    } else if (button.classList.contains('chat-asn-link')) {
      const asn = button.getAttribute('data-asn');
      if (asn) onLinkClick('asn', asn);
    }
  };

  return (
    <div className={cn('flex gap-3 message-enter', isUser ? 'justify-end' : 'justify-start')}>
      {/* AI Avatar */}
      {!isUser && (
        <div className="w-8 h-8 bg-navy-800 text-white rounded-md flex items-center justify-center flex-shrink-0 mt-1">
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
                className="text-[12px] bg-cream border border-line text-navy-600 px-2 py-0.5 rounded-full flex items-center gap-1 font-medium"
              >
                <span className="inline-block w-1.5 h-1.5 bg-green-500 rounded-full" />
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
              ? 'bg-navy-800 text-white font-medium rounded-tr-sm'
              : 'bg-white border border-line text-charcoal rounded-tl-sm prose-hussio shadow-card'
          )}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap">{message.content}</p>
          ) : (
            <div className="prose-hussio" dangerouslySetInnerHTML={{ __html: parseMessageContent(message.content) }} />
          )}

          {message.isStreaming && (
            <span className="inline-block w-1.5 h-4 bg-navy-800 ml-1 cursor-blink align-middle" />
          )}
        </div>

        {/* Timestamp */}
        <span className="text-[11px] text-navy-600 px-1 font-medium mt-0.5">
          {formatDate(message.timestamp)}
        </span>
      </div>

      {/* User avatar */}
      {isUser && (
        <div className="w-8 h-8 bg-navy-50 border border-line text-navy-700 rounded-md flex items-center justify-center flex-shrink-0 mt-1">
          <span className="text-[12px] font-bold">U</span>
        </div>
      )}
    </div>
  );
}
