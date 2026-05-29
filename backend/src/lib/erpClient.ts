import axios from 'axios';
import crypto from 'crypto';
import FormData from 'form-data';
import { logger } from './logger';

/**
 * ============================================================
 * 800best / QianYi WMS — Glink Overseas Warehouse API Client
 * Docs:     https://open.800best.com/doc/api
 * Prod:     https://asia.qianyierp.com/gateway/api/glink
 * Test:     http://kytest.800best.com/gateway/api/glink
 * ============================================================
 *
 * HOW IT WORKS:
 *  - All requests: POST multipart/form-data
 *  - Required params: serviceType, bizData (JSON string), partnerId, sign
 *  - Signature: sign = MD5(bizData + partnerKey)
 *  - partnerId: "GLINK" (production) | "GLINKTEST" (test)
 *  - Response: { success, code?, message?, data }
 *
 * serviceType naming convention: GLINK_{VERB}_{OBJECT}_NOTIFY
 * ✅ = confirmed from official docs
 * 🔍 = inferred from naming pattern (verify if API calls fail)
 * ============================================================
 */

// ─── Config ──────────────────────────────────────────────────

// Endpoint API Glink WMS.
// LƯU Ý: asia.qianyierp.com là WEB PORTAL (trả HTML/404), KHÔNG phải API gateway.
// Gateway Glink nằm ở host 800best:
//   • Test (đã xác nhận hoạt động): http://kytest.800best.com/gateway/api/glink
//   • Prod: lấy URL chính thức từ 800best (cấp kèm partnerKey/customerCode)
// Cấu hình qua QERP_API_URL (URL đầy đủ). Mặc định dùng endpoint test.
const BASE_URL = process.env.QERP_API_URL || 'http://kytest.800best.com/gateway/api/glink';

const PARTNER_ID = process.env.QERP_PARTNER_ID || 'GLINK';

// ─── Signature ───────────────────────────────────────────────

function generateSign(bizData: string, partnerKey: string): string {
  // sign = MD5(bizData + partnerKey)
  return crypto.createHash('md5').update(bizData + partnerKey, 'utf8').digest('hex');
}

// ─── Core Request ─────────────────────────────────────────────

async function callApi<T = unknown>(
  serviceType: string,
  bizParamObj: Record<string, unknown> = {}
): Promise<T> {
  const partnerKey = process.env.QERP_PARTNER_KEY || '';
  const bizData    = JSON.stringify(bizParamObj);
  const sign       = generateSign(bizData, partnerKey);

  const form = new FormData();
  form.append('serviceType', serviceType);
  form.append('bizData',     bizData);
  form.append('partnerId',   PARTNER_ID);
  form.append('sign',        sign);

  logger.debug(`Glink API [${serviceType}]`, { bizData });

  const response = await axios.post(BASE_URL, form, {
    headers: form.getHeaders(),
    timeout: 20000,
  });

  const { success, code, message, data } = response.data;

  if (!success) {
    throw new Error(`Glink API Error [${serviceType}]: ${message || 'Unknown error'} (code: ${code})`);
  }

  return (data ?? response.data) as T;
}

// ═══════════════════════════════════════════════════════════════
// INVENTORY — 库存管理
// ═══════════════════════════════════════════════════════════════

export interface StockItem {
  customerCode:    string;
  warehouseCode:   string;
  warehouseName:   string;
  productCode:     string;
  productName:     string;
  totalQty:        number;
  availableQty:    number;
  frozenQty:       number;
  onwayQty:        number;
  damagedQty:      number;
}

export interface StockQueryResult {
  totalCount: number;
  pageNo:     number;
  pageSize:   number;
  list:       StockItem[];
}

/** ✅ 明细库存查询接口 — serviceType confirmed */
export async function queryInventory(params: {
  customerCode?:  string;
  warehouseCode?: string;
  productCode?:   string;
  pageNo?:        number;
  pageSize?:      number;
}) {
  return callApi<StockQueryResult>('GLINK_QUERY_STOCK_DETAIL_NOTIFY', {
    customerCode:  params.customerCode  ?? process.env.QERP_CUSTOMER_CODE,
    warehouseCode: params.warehouseCode,
    productCode:   params.productCode,
    pageNo:        params.pageNo   ?? 1,
    pageSize:      params.pageSize ?? 50,
  });
}

/** Filter low-stock items client-side */
export async function queryLowStockInventory(threshold = 10) {
  const result = await queryInventory({ pageSize: 200 });
  const items  = result?.list ?? [];
  return items.filter(i => i.availableQty <= threshold);
}

/** ✅ 查询库位库存接口 — confirmed (page 64200) */
export async function queryLocationStock(params: {
  warehouseCode?: string;
  productCode?:   string;
  pageNo?:        number;
  pageSize?:      number;
}) {
  return callApi('GLINK_QUERY_LOCATION_STOCK_NOTIFY', {
    customerCode:  process.env.QERP_CUSTOMER_CODE,
    warehouseCode: params.warehouseCode,
    productCode:   params.productCode,
    pageNo:        params.pageNo   ?? 1,
    pageSize:      params.pageSize ?? 50,
  });
}

/** ✅ 库存日志查询接口 — confirmed (page 64220) */
export async function queryStockLog(params: {
  warehouseCode?: string;
  productCode?:   string;
  startTime?:     string;
  endTime?:       string;
  pageNo?:        number;
  pageSize?:      number;
}) {
  return callApi('GLINK_QUERY_STOCK_LOG_NOTIFY', {
    customerCode:  process.env.QERP_CUSTOMER_CODE,
    warehouseCode: params.warehouseCode,
    productCode:   params.productCode,
    startTime:     params.startTime,
    endTime:       params.endTime,
    pageNo:        params.pageNo   ?? 1,
    pageSize:      params.pageSize ?? 50,
  });
}

/** ✅ 查询库存调整接口 — confirmed (page 64202) */
export async function queryStockAdjustment(params: {
  startTime?: string;
  endTime?:   string;
  pageNo?:    number;
  pageSize?:  number;
}) {
  return callApi('GLINK_QUERY_STOCK_ADJUSTMENT_NOTIFY', {
    customerCode: process.env.QERP_CUSTOMER_CODE,
    startTime:    params.startTime,
    endTime:      params.endTime,
    pageNo:       params.pageNo   ?? 1,
    pageSize:     params.pageSize ?? 50,
  });
}

// ═══════════════════════════════════════════════════════════════
// OUTBOUND ORDERS — 出库单管理
// ═══════════════════════════════════════════════════════════════

export interface CreateOrderParams {
  customerCode:        string;
  orderNumber:         string;    // unique, from client system
  warehouseCode:       string;
  orderTime:           string;    // yyyy-MM-dd'T'HH:mm:ssZ
  carrier:             string;
  shippingService:     string;    // STD for standard
  shippingLabelSource: string;    // API | WMS_GEN | ATTACHMENT
  shipTo: {
    name:         string;
    mobilePhone:  string;
    street1:      string;
    city:         string;
    state:        string;
    zipCode:      string;
    countryCode:  string;
    street2?:     string;
    company?:     string;
    email?:       string;
  };
  items: Array<{
    productCode: string;
    qty:         number;
    name?:       string;
  }>;
  shipFrom?: {
    street1:     string;
    city:        string;
    state:       string;
    zipCode:     string;
    countryCode: string;
    name?:       string;
  };
  remark?:     string;
  orderType?:  string;    // B2C | B2B | DISPOSAL | TRANSFER | RTV
  salesChannel?: string;
}

/** ✅ 创建订单接口 — confirmed (page 63816) */
export async function createOrder(params: CreateOrderParams) {
  return callApi('GLINK_CREATE_ORDER_NOTIFY', {
    request: {
      customerCode:   params.customerCode,
      orderNumber:    params.orderNumber,
      warehouseCode:  params.warehouseCode,
      orderTime:      params.orderTime,
      remark:         params.remark,
      orderType:      params.orderType ?? 'B2C',
      salesChannel:   params.salesChannel,
      shippingInstructions: {
        carrier:             params.carrier,
        shippingService:     params.shippingService,
        shippingLabelSource: params.shippingLabelSource,
      },
      shipTo:  params.shipTo,
      items:   params.items,
      shipFrom: params.shipFrom,
    },
  });
}

/** 🔍 取消订单接口 — inferred serviceType */
export async function cancelOrder(params: {
  customerCode: string;
  orderNumber:  string;
  reason?:      string;
}) {
  return callApi('GLINK_CANCEL_ORDER_NOTIFY', {
    customerCode: params.customerCode,
    orderNumber:  params.orderNumber,
    cancelReason: params.reason,
  });
}

/** 🔍 查询出库单（分页）接口-V2 — inferred serviceType */
export async function queryOutboundOrders(params: {
  customerCode?:  string;
  warehouseCode?: string;
  orderStatus?:   string;
  startTime?:     string;
  endTime?:       string;
  pageNo?:        number;
  pageSize?:      number;
}) {
  return callApi('GLINK_BATCH_QUERY_ORDER_NOTIFY', {
    customerCode:  params.customerCode  ?? process.env.QERP_CUSTOMER_CODE,
    warehouseCode: params.warehouseCode,
    orderStatus:   params.orderStatus,
    startTime:     params.startTime,
    endTime:       params.endTime,
    pageNo:        params.pageNo   ?? 1,
    pageSize:      params.pageSize ?? 50,
  });
}

/** 🔍 查询订单接口 (single order) — inferred serviceType */
export async function queryOrder(params: {
  customerCode?:  string;
  orderNumber?:   string;
  warehouseCode?: string;
}) {
  return callApi('GLINK_QUERY_ORDER_NOTIFY', {
    customerCode:  params.customerCode ?? process.env.QERP_CUSTOMER_CODE,
    orderNumber:   params.orderNumber,
    warehouseCode: params.warehouseCode,
  });
}

/** Helper: unshipped orders */
export async function queryUnshippedOrders() {
  return queryOutboundOrders({ orderStatus: 'WAIT_SHIP', pageSize: 100 });
}

// ═══════════════════════════════════════════════════════════════
// INBOUND ORDERS (ASN) — 入库单管理
// ═══════════════════════════════════════════════════════════════

/** ✅ 查询入库单（分页）接口-V2 — confirmed (page 64198) */
export async function queryInboundOrders(params: {
  customerCode?:  string;
  warehouseCode?: string;
  asnStatus?:     string;
  startTime?:     string;
  endTime?:       string;
  pageNo?:        number;
  pageSize?:      number;
}) {
  return callApi('GLINK_BATCH_QUERY_ASN_NOTIFY', {
    customerCode:  params.customerCode ?? process.env.QERP_CUSTOMER_CODE,
    warehouseCode: params.warehouseCode,
    asnStatus:     params.asnStatus,
    startTime:     params.startTime,
    endTime:       params.endTime,
    pageNo:        params.pageNo   ?? 1,
    pageSize:      params.pageSize ?? 50,
  });
}

/** 🔍 创建入库单接口 — inferred serviceType */
export async function createInboundOrder(params: {
  customerCode:  string;
  warehouseCode: string;
  asnNumber:     string;
  expectedDate?: string;
  items: Array<{ productCode: string; expectedQty: number }>;
  remark?: string;
}) {
  return callApi('GLINK_CREATE_ASN_NOTIFY', {
    customerCode:  params.customerCode,
    warehouseCode: params.warehouseCode,
    asnNumber:     params.asnNumber,
    expectedDate:  params.expectedDate,
    asnItems:      params.items,
    remark:        params.remark,
  });
}

/** 🔍 取消入库单接口 — inferred serviceType */
export async function cancelInboundOrder(params: {
  customerCode: string;
  asnNumber:    string;
  reason?:      string;
}) {
  return callApi('GLINK_CANCEL_ASN_NOTIFY', {
    customerCode: params.customerCode,
    asnNumber:    params.asnNumber,
    cancelReason: params.reason,
  });
}

// ═══════════════════════════════════════════════════════════════
// WAREHOUSE & CARRIER — 仓库/承运商
// ═══════════════════════════════════════════════════════════════

/** 🔍 仓库查询接口 — inferred serviceType */
export async function queryWarehouses(params?: { customerCode?: string }) {
  return callApi('GLINK_QUERY_WAREHOUSE_NOTIFY', {
    customerCode: params?.customerCode ?? process.env.QERP_CUSTOMER_CODE,
  });
}

/** ✅ 承运商查询接口 — confirmed (page 64182) */
export async function queryCarriers(params?: { customerCode?: string }) {
  return callApi('GLINK_QUERY_CARRIER_NOTIFY', {
    customerCode: params?.customerCode ?? process.env.QERP_CUSTOMER_CODE,
  });
}

// ═══════════════════════════════════════════════════════════════
// PRODUCTS — 商品管理
// ═══════════════════════════════════════════════════════════════

export interface ProductInfo {
  productCode:      string;
  productName:      string;
  barCode?:         string;
  weight?:          number;
  length?:          number;
  width?:           number;
  height?:          number;
  category?:        string;
  imageUrl?:        string;
  declaredValue?:   number;
  declaredName?:    string;
  countryOfOrigin?: string;
}

/** 🔍 批量创建或更新商品信息接口 — inferred serviceType */
export async function createOrUpdateProducts(products: ProductInfo[]) {
  return callApi('GLINK_BATCH_CREATE_PRODUCT_NOTIFY', {
    customerCode: process.env.QERP_CUSTOMER_CODE,
    productList:  products,
  });
}

/** 🔍 查询商品信息接口 — inferred serviceType */
export async function queryProducts(params: {
  customerCode?: string;
  productCode?:  string;
  productName?:  string;
  pageNo?:       number;
  pageSize?:     number;
}) {
  return callApi('GLINK_QUERY_PRODUCT_NOTIFY', {
    customerCode: params.customerCode ?? process.env.QERP_CUSTOMER_CODE,
    productCode:  params.productCode,
    productName:  params.productName,
    pageNo:       params.pageNo   ?? 1,
    pageSize:     params.pageSize ?? 50,
  });
}

// ═══════════════════════════════════════════════════════════════
// LEGACY-COMPATIBLE EXPORT (used in agentService + erpTools)
// ═══════════════════════════════════════════════════════════════

export const erpClient = {
  // Inventory
  getInventory:        (p?: { productCode?: string; warehouseCode?: string }) =>
    queryInventory({ productCode: p?.productCode, warehouseCode: p?.warehouseCode }),
  getLowStockItems:    (threshold?: number) => queryLowStockInventory(threshold),
  getLocationStock:    queryLocationStock,
  getStockLog:         queryStockLog,
  getStockAdjustment:  queryStockAdjustment,

  // Outbound
  getOrders:           (p?: { orderStatus?: string; startTime?: string; endTime?: string }) =>
    queryOutboundOrders({ orderStatus: p?.orderStatus, startTime: p?.startTime, endTime: p?.endTime }),
  getUnshippedOrders:  queryUnshippedOrders,
  getOrderDetail:      (orderNumber: string) => queryOrder({ orderNumber }),
  createOrder,
  cancelOrder:         (orderNumber: string, reason?: string) =>
    cancelOrder({ customerCode: process.env.QERP_CUSTOMER_CODE || '', orderNumber, reason }),

  // Inbound / ASN
  getInboundOrders:    (p?: { asnStatus?: string; startTime?: string; endTime?: string }) =>
    queryInboundOrders({ asnStatus: p?.asnStatus, startTime: p?.startTime, endTime: p?.endTime }),
  createInboundOrder,
  cancelInboundOrder:  (asnNumber: string, reason?: string) =>
    cancelInboundOrder({ customerCode: process.env.QERP_CUSTOMER_CODE || '', asnNumber, reason }),

  // Products
  getProducts:         (p?: { productCode?: string; productName?: string }) =>
    queryProducts({ productCode: p?.productCode, productName: p?.productName }),
  createOrUpdateProducts,

  // Infra
  getWarehouseList:    queryWarehouses,
  getCarrierList:      queryCarriers,
};
