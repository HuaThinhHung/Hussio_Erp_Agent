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
  frozenQty:     number;   // hàng đang giữ / đặt trước
  onwayQty:      number;   // hàng đang về
  damagedQty:    number;   // hàng hỏng
}

export interface StockQueryResult {
  totalCount: number;
  pageNo:     number;
  pageSize:   number;
  list:       StockItem[];
}

export interface LocationStockItem {
  warehouseCode:  string;
  locationCode:   string;
  productCode:    string;
  productName:    string;
  qty:            number;
}

export interface StockLogItem {
  productCode:   string;
  productName:   string;
  warehouseCode: string;
  changeType:    string;
  changeQty:     number;
  beforeQty:     number;
  afterQty:      number;
  operateTime:   string;
  orderNumber?:  string;
  remark?:       string;
}

// ===========================
// Glink WMS — Đơn xuất kho
// ===========================

export interface GlinkOrderItem {
  productCode:   string;
  productName?:  string;
  qty:           number;
  trackingNumber?: string;
}

export interface GlinkShipTo {
  name:        string;
  mobilePhone: string;
  street1:     string;
  street2?:    string;
  city:        string;
  state:       string;
  zipCode:     string;
  countryCode: string;
  company?:    string;
  email?:      string;
}

export interface GlinkOrder {
  customerCode:    string;
  orderNumber:     string;
  warehouseCode:   string;
  orderStatus:     string; // WAIT_SHIP | SHIPPED | COMPLETED | CANCELLED
  orderTime:       string;
  carrier?:        string;
  shippingService?: string;
  trackingNumber?: string;
  shipTo:          GlinkShipTo;
  items:           GlinkOrderItem[];
  remark?:         string;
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

export interface GlinkAsnItem {
  productCode:  string;
  productName?: string;
  expectedQty:  number;
  receivedQty?: number;
}

export interface GlinkAsn {
  customerCode:  string;
  warehouseCode: string;
  asnNumber:     string;
  asnStatus:     string; // CREATED | RECEIVED | COMPLETED | CANCELLED
  expectedDate?: string;
  items:         GlinkAsnItem[];
  remark?:       string;
  createTime?:   string;
}

export interface GlinkAsnListResult {
  totalCount: number;
  pageNo:     number;
  pageSize:   number;
  list:       GlinkAsn[];
}

// ===========================
// Glink WMS — Sản phẩm
// ===========================

export interface GlinkProduct {
  productCode:       string;
  productName:       string;
  barCode?:          string;
  weight?:           number;
  length?:           number;
  width?:            number;
  height?:           number;
  category?:         string;
  imageUrl?:         string;
  declaredValue?:    number;
  declaredName?:     string;
  countryOfOrigin?:  string;
}

// ===========================
// Glink WMS — Kho & Carrier
// ===========================

export interface GlinkWarehouse {
  warehouseCode: string;
  warehouseName: string;
  countryCode?:  string;
  city?:         string;
  address?:      string;
}

export interface GlinkCarrier {
  carrierCode:   string;
  carrierName:   string;
  services?:     string[];
}

// ===========================
// Cron / Alert Types
// ===========================

export interface LowStockAlert {
  productCode:  string;
  productName:  string;
  warehouseCode: string;
  availableQty: number;
  threshold:    number;
  urgency:      'low' | 'medium' | 'high' | 'critical';
}
