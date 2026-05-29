import Anthropic from '@anthropic-ai/sdk';
import { erpClient } from '../lib/erpClient';
import { logger } from '../lib/logger';

/**
 * ============================================================
 * Claude Tool Definitions — 800best Glink WMS API
 * ============================================================
 * These tools are passed to Claude's Tool Use / Function Calling.
 * Claude decides which tool to call based on user intent.
 * ============================================================
 */

export const ERP_TOOLS: Anthropic.Tool[] = [

  // ── INVENTORY ─────────────────────────────────────────────

  {
    name: 'get_inventory',
    description:
      'Lấy thông tin tồn kho từ kho hàng 800best/QianYi WMS. ' +
      'Dùng khi user hỏi: số lượng sản phẩm còn lại, tồn kho SKU nào đó, ' +
      'kiểm tra hàng trong kho, available stock.',
    input_schema: {
      type: 'object' as const,
      properties: {
        productCode: {
          type: 'string',
          description: 'Mã sản phẩm / SKU (lọc 1 sản phẩm cụ thể)',
        },
        warehouseCode: {
          type: 'string',
          description: 'Mã kho (nếu muốn lọc theo kho)',
        },
        pageSize: {
          type: 'number',
          description: 'Số bản ghi trả về (mặc định 50, tối đa 200)',
        },
      },
    },
  },

  {
    name: 'get_low_stock_alert',
    description:
      'Lấy danh sách sản phẩm sắp hết hàng (tồn kho thấp). ' +
      'Dùng khi user hỏi: sản phẩm nào cần nhập thêm, hàng sắp hết, cảnh báo tồn kho.',
    input_schema: {
      type: 'object' as const,
      properties: {
        threshold: {
          type: 'number',
          description: 'Ngưỡng tồn kho thấp (mặc định: 10 cái)',
        },
      },
    },
  },

  // ── OUTBOUND ORDERS ────────────────────────────────────────

  {
    name: 'get_outbound_orders',
    description:
      'Lấy danh sách đơn xuất kho (outbound orders) từ WMS. ' +
      'Dùng khi user hỏi: đơn hàng đang xử lý, đơn nào chưa ship, tình trạng đơn.',
    input_schema: {
      type: 'object' as const,
      properties: {
        orderStatus: {
          type: 'string',
          description: 'Trạng thái đơn: WAIT_SHIP | SHIPPED | COMPLETED | CANCELLED',
        },
        startTime: {
          type: 'string',
          description: 'Từ ngày (yyyy-MM-dd HH:mm:ss)',
        },
        endTime: {
          type: 'string',
          description: 'Đến ngày (yyyy-MM-dd HH:mm:ss)',
        },
        warehouseCode: {
          type: 'string',
          description: 'Mã kho',
        },
        pageSize: {
          type: 'number',
          description: 'Số bản ghi (mặc định 50)',
        },
      },
    },
  },

  {
    name: 'get_unshipped_orders',
    description:
      'Lấy đơn hàng chưa xuất kho (WAIT_SHIP). ' +
      'Dùng khi user hỏi: đơn nào chưa giao, đơn đang chờ xuất kho, tồn đọng.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },

  {
    name: 'get_order_detail',
    description:
      'Lấy chi tiết một đơn hàng cụ thể theo số đơn. ' +
      'Dùng khi user hỏi về 1 đơn cụ thể: trạng thái, tracking, sản phẩm trong đơn.',
    input_schema: {
      type: 'object' as const,
      properties: {
        orderNumber: {
          type: 'string',
          description: 'Số đơn hàng (order number)',
        },
      },
      required: ['orderNumber'],
    },
  },

  {
    name: 'create_outbound_order',
    description:
      'Tạo đơn xuất kho mới trong WMS. ' +
      'Dùng khi user muốn: tạo đơn giao hàng, xuất kho, tạo shipment.',
    input_schema: {
      type: 'object' as const,
      properties: {
        orderNumber: {
          type: 'string',
          description: 'Mã đơn hàng (unique, do hệ thống khách tạo)',
        },
        warehouseCode: {
          type: 'string',
          description: 'Mã kho xuất hàng',
        },
        carrier: {
          type: 'string',
          description: 'Hãng vận chuyển (vd: UPS, FEDEX, USPS)',
        },
        shippingService: {
          type: 'string',
          description: 'Dịch vụ vận chuyển (STD = standard)',
        },
        recipientName: {
          type: 'string',
          description: 'Tên người nhận',
        },
        recipientPhone: {
          type: 'string',
          description: 'Số điện thoại người nhận',
        },
        address: {
          type: 'string',
          description: 'Địa chỉ giao hàng (street1)',
        },
        city: { type: 'string', description: 'Thành phố' },
        state: { type: 'string', description: 'Bang/Tỉnh' },
        zipCode: { type: 'string', description: 'Mã bưu điện' },
        countryCode: { type: 'string', description: 'Mã quốc gia (US, VN, ...)' },
        items: {
          type: 'array',
          description: 'Danh sách sản phẩm',
          items: {
            type: 'object',
            properties: {
              productCode: { type: 'string' },
              qty: { type: 'number' },
            },
            required: ['productCode', 'qty'],
          },
        },
        remark: { type: 'string', description: 'Ghi chú' },
      },
      required: ['orderNumber', 'warehouseCode', 'carrier', 'recipientName', 'address', 'city', 'state', 'zipCode', 'countryCode', 'items'],
    },
  },

  {
    name: 'cancel_order',
    description:
      'Hủy một đơn xuất kho. Dùng khi user muốn hủy đơn chưa xuất kho.',
    input_schema: {
      type: 'object' as const,
      properties: {
        orderNumber: { type: 'string', description: 'Số đơn hàng cần hủy' },
        reason: { type: 'string', description: 'Lý do hủy đơn' },
      },
      required: ['orderNumber'],
    },
  },

  // ── INBOUND ORDERS (ASN) ───────────────────────────────────

  {
    name: 'get_inbound_orders',
    description:
      'Lấy danh sách đơn nhập kho (ASN - Advance Shipping Notice). ' +
      'Dùng khi user hỏi: hàng nhập kho, đơn nhập hàng, ASN.',
    input_schema: {
      type: 'object' as const,
      properties: {
        asnStatus: {
          type: 'string',
          description: 'Trạng thái ASN: CREATED | RECEIVED | COMPLETED | CANCELLED',
        },
        startTime: { type: 'string', description: 'Từ ngày (yyyy-MM-dd HH:mm:ss)' },
        endTime:   { type: 'string', description: 'Đến ngày (yyyy-MM-dd HH:mm:ss)' },
      },
    },
  },

  {
    name: 'create_inbound_order',
    description:
      'Tạo đơn nhập kho mới (ASN). ' +
      'Dùng khi user muốn tạo phiếu nhập kho, báo hàng về kho.',
    input_schema: {
      type: 'object' as const,
      properties: {
        warehouseCode: { type: 'string', description: 'Mã kho nhận hàng' },
        asnNumber:     { type: 'string', description: 'Số ASN (unique)' },
        expectedDate:  { type: 'string', description: 'Ngày dự kiến hàng về (yyyy-MM-dd)' },
        items: {
          type: 'array',
          description: 'Danh sách sản phẩm nhập',
          items: {
            type: 'object',
            properties: {
              productCode:  { type: 'string' },
              expectedQty:  { type: 'number' },
            },
            required: ['productCode', 'expectedQty'],
          },
        },
        remark: { type: 'string', description: 'Ghi chú' },
      },
      required: ['warehouseCode', 'asnNumber', 'items'],
    },
  },

  // ── PRODUCTS ───────────────────────────────────────────────

  {
    name: 'get_products',
    description:
      'Tìm kiếm thông tin sản phẩm trong WMS. ' +
      'Dùng khi user hỏi: thông tin sản phẩm, mã SKU, tên sản phẩm.',
    input_schema: {
      type: 'object' as const,
      properties: {
        productCode: { type: 'string', description: 'Mã sản phẩm / SKU' },
        productName: { type: 'string', description: 'Tên sản phẩm (tìm kiếm gần đúng)' },
        pageSize:    { type: 'number', description: 'Số bản ghi (mặc định 50)' },
      },
    },
  },

  // ── WAREHOUSE & CARRIER ────────────────────────────────────

  {
    name: 'get_warehouses',
    description:
      'Lấy danh sách kho hàng đang sử dụng. ' +
      'Dùng khi user hỏi: kho nào đang dùng, mã kho, danh sách warehouse.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },

  {
    name: 'get_carriers',
    description:
      'Lấy danh sách hãng vận chuyển có thể dùng. ' +
      'Dùng khi user hỏi: có thể dùng vận chuyển nào, danh sách carrier.',
    input_schema: {
      type: 'object' as const,
      properties: {},
    },
  },
];

// ═══════════════════════════════════════════════════════════════
// Tool Executor — Maps tool_name → actual Glink API call
// ═══════════════════════════════════════════════════════════════

export async function executeTool(
  toolName: string,
  toolInput: Record<string, unknown>
): Promise<string> {
  logger.info(`Executing tool: ${toolName}`, { input: toolInput });

  try {
    let result: unknown;

    switch (toolName) {

      // ── Inventory ─────────────────────────────────────────
      case 'get_inventory':
        result = await erpClient.getInventory({
          productCode:   toolInput.productCode   as string | undefined,
          warehouseCode: toolInput.warehouseCode as string | undefined,
        });
        break;

      case 'get_low_stock_alert':
        result = await erpClient.getLowStockItems(
          (toolInput.threshold as number) || 10
        );
        break;

      // ── Outbound Orders ───────────────────────────────────
      case 'get_outbound_orders':
        result = await erpClient.getOrders({
          orderStatus:   toolInput.orderStatus   as string | undefined,
          startTime:     toolInput.startTime     as string | undefined,
          endTime:       toolInput.endTime       as string | undefined,
        });
        break;

      case 'get_unshipped_orders':
        result = await erpClient.getUnshippedOrders();
        break;

      case 'get_order_detail':
        result = await erpClient.getOrderDetail(toolInput.orderNumber as string);
        break;

      case 'create_outbound_order': {
        const now = new Date().toISOString().replace('Z', '+0000');
        result = await erpClient.createOrder({
          customerCode:        process.env.QERP_CUSTOMER_CODE || '',
          orderNumber:         toolInput.orderNumber as string,
          warehouseCode:       toolInput.warehouseCode as string,
          orderTime:           now,
          carrier:             toolInput.carrier as string,
          shippingService:     (toolInput.shippingService as string) || 'STD',
          shippingLabelSource: 'WMS_GEN',
          shipTo: {
            name:        toolInput.recipientName as string,
            mobilePhone: toolInput.recipientPhone as string || '',
            street1:     toolInput.address as string,
            city:        toolInput.city as string,
            state:       toolInput.state as string,
            zipCode:     toolInput.zipCode as string,
            countryCode: toolInput.countryCode as string,
          },
          items: toolInput.items as Array<{ productCode: string; qty: number }>,
          remark: toolInput.remark as string | undefined,
        });
        break;
      }

      case 'cancel_order':
        result = await erpClient.cancelOrder(
          toolInput.orderNumber as string,
          toolInput.reason as string | undefined
        );
        break;

      // ── Inbound Orders ────────────────────────────────────
      case 'get_inbound_orders':
        result = await erpClient.getInboundOrders({
          asnStatus:  toolInput.asnStatus  as string | undefined,
          startTime:  toolInput.startTime  as string | undefined,
          endTime:    toolInput.endTime    as string | undefined,
        });
        break;

      case 'create_inbound_order':
        result = await erpClient.createInboundOrder({
          customerCode:  process.env.QERP_CUSTOMER_CODE || '',
          warehouseCode: toolInput.warehouseCode as string,
          asnNumber:     toolInput.asnNumber as string,
          expectedDate:  toolInput.expectedDate as string | undefined,
          items:         toolInput.items as Array<{ productCode: string; expectedQty: number }>,
          remark:        toolInput.remark as string | undefined,
        });
        break;

      // ── Products ──────────────────────────────────────────
      case 'get_products':
        result = await erpClient.getProducts({
          productCode: toolInput.productCode as string | undefined,
          productName: toolInput.productName as string | undefined,
        });
        break;

      // ── Warehouse & Carrier ───────────────────────────────
      case 'get_warehouses':
        result = await erpClient.getWarehouseList();
        break;

      case 'get_carriers':
        result = await erpClient.getCarrierList();
        break;

      default:
        result = { error: `Unknown tool: ${toolName}` };
    }

    return JSON.stringify(result, null, 2);
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`Tool execution failed: ${toolName}`, { error: errMsg });
    return JSON.stringify({ error: errMsg });
  }
}
