// ===========================
// Core Types
// ===========================

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

// ===========================
// Chat / Agent Types
// ===========================

export type MessageRole = 'user' | 'assistant';

export interface ChatMessage {
  role: MessageRole;
  content: string;
  timestamp?: Date;
}

export interface ChatRequest {
  message: string;
  conversationId?: string;
  history?: ChatMessage[];
}

export interface ChatResponse {
  reply: string;
  conversationId: string;
  toolsUsed?: string[];
}

// ===========================
// Tồn kho phân loại (snapshot scrape) + doanh thu (Google Sheet)
// → định nghĩa chi tiết nằm trong services/storageService.ts
//   (InventoryItem, InventoryData, RevenueData, DaySnapshot...).
//   Các type WMS Glink cũ (API trả phí) đã được gỡ bỏ.
// ===========================
