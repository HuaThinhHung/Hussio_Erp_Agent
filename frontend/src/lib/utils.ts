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
    get_inventory: 'Kiểm tra tồn kho',
    get_low_stock_alert: 'Cảnh báo hàng thấp',
    get_outbound_orders: 'Đơn xuất kho',
    get_unshipped_orders: 'Đơn chờ xuất',
    get_order_detail: 'Chi tiết đơn hàng',
    create_outbound_order: 'Tạo đơn xuất kho',
    cancel_order: 'Hủy đơn',
    get_inbound_orders: 'Đơn nhập kho (ASN)',
    create_inbound_order: 'Tạo phiếu nhập ASN',
    get_products: 'Tìm sản phẩm',
    get_warehouses: 'Danh sách kho',
    get_carriers: 'Danh sách vận chuyển',
  };
  return labels[toolName] || toolName;
}

export function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}
