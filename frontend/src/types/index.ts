// ===========================
// Chat / UI Types
// ===========================

export type MessageRole = 'user' | 'assistant';

export interface Message {
  id:           string;
  role:         MessageRole;
  content:      string;
  timestamp:    Date;
  toolsUsed?:   string[];
  isStreaming?: boolean;
}

export interface Conversation {
  id:        string;
  title:     string;
  messages:  Message[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ChatApiResponse {
  success: boolean;
  data?: {
    reply:           string;
    conversationId:  string;
    toolsUsed:       string[];
  };
  error?: string;
}

// ===========================
// Glink WMS — Tồn kho
// ===========================

export interface StockItem {
  customerCode:  string;
  warehouseCode: string;
  warehouseName: string;
  productCode:   string;
  productName:   string;
  totalQty:      number;
  availableQty:  number;
  frozenQty:     number;  // đang giữ / đặt trước
  onwayQty:      number;  // đang về
  damagedQty:    number;  // hàng hỏng
}

export interface StockQueryResult {
  totalCount: number;
  pageNo:     number;
  pageSize:   number;
  list:       StockItem[];
}

// ===========================
// Glink WMS — Đơn xuất kho
// ===========================

export interface GlinkOrder {
  orderNumber:     string;
  warehouseCode:   string;
  orderStatus:     string; // WAIT_SHIP | SHIPPED | COMPLETED | CANCELLED
  orderTime:       string;
  carrier?:        string;
  trackingNumber?: string;
  shipTo?: {
    name:    string;
    street1: string;
    city:    string;
    state:   string;
    zipCode: string;
    countryCode: string;
  };
  items?: Array<{
    productCode: string;
    productName?: string;
    qty:         number;
  }>;
}

export interface GlinkOrderListResult {
  totalCount: number;
  pageNo:     number;
  pageSize:   number;
  list:       GlinkOrder[];
}

// ===========================
// Glink WMS — Đơn nhập kho (ASN)
// ===========================

export interface GlinkAsn {
  asnNumber:     string;
  warehouseCode: string;
  asnStatus:     string; // CREATED | RECEIVED | COMPLETED | CANCELLED
  expectedDate?: string;
  createTime?:   string;
  items?: Array<{
    productCode:  string;
    expectedQty:  number;
    receivedQty?: number;
  }>;
}

// ===========================
// Glink WMS — Sản phẩm / Kho / Carrier
// ===========================

export interface GlinkProduct {
  productCode:  string;
  productName:  string;
  barCode?:     string;
  imageUrl?:    string;
  weight?:      number;
  category?:    string;
}

export interface GlinkWarehouse {
  warehouseCode: string;
  warehouseName: string;
  countryCode?:  string;
}

export interface GlinkCarrier {
  carrierCode: string;
  carrierName: string;
}

// ===========================
// Dashboard
// ===========================

export interface DashboardStats {
  todayRevenue:   number;
  todayOrders:    number;
  pendingOrders:  number;
  lowStockItems:  number;
}
