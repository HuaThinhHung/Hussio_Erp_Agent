import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount);
}

export function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getToolLabel(toolName: string): string {
  const labels: Record<string, string> = {
    get_business_overview: 'Tổng quan kinh doanh',
    detect_anomalies: 'Phát hiện bất thường',
    get_history_trend: 'Xu hướng theo thời gian',
    get_inventory_overview: 'Tổng quan tồn kho',
    get_sku_stock: 'Tra cứu tồn theo mã',
    get_purchase_advisory: 'Gợi ý nhập/xả hàng',
    get_revenue_pl: 'Doanh thu & lời/lỗ',
    simulate_purchase: 'Mô phỏng nhập hàng',
    get_channel_dashboard: 'Số liệu kênh bán',
  };
  return labels[toolName] || toolName;
}

export function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}
