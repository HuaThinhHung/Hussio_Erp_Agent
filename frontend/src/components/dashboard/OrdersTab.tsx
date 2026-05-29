'use client';

import { useState, useEffect } from 'react';
import { GlinkOrder } from '@/types';
import { getUnshippedOrders, getOrderDetail, cancelOrder } from '@/lib/api';
import { Search, RefreshCw, X, Send, Sparkles, Truck, MapPin, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface OrdersTabProps {
  onAskAI: (prompt: string) => void;
  onOrdersLoaded: (count: number) => void;
}

export default function OrdersTab({ onAskAI, onOrdersLoaded }: OrdersTabProps) {
  const [orders, setOrders] = useState<GlinkOrder[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [selectedOrder, setSelectedOrder] = useState<GlinkOrder | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>('');
  const [showCancelModal, setShowCancelModal] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>('Khách hàng yêu cầu hủy đơn');

  const fetchOrders = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getUnshippedOrders() as { success: boolean; data?: { list?: GlinkOrder[] } | GlinkOrder[] };
      if (res.success && res.data) {
        const d = res.data as { list?: GlinkOrder[] } | GlinkOrder[];
        const orderList: GlinkOrder[] = Array.isArray(d) ? d : (d.list ?? []);
        setOrders(orderList);
        onOrdersLoaded(orderList.length);
      }
    } catch (err) {
      console.error('Lỗi lấy đơn hàng:', err);
      setError('Không thể lấy danh sách đơn chờ xuất kho từ WMS.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectOrder = async (order: GlinkOrder) => {
    setSelectedOrder(order);
    setDetailLoading(true);
    try {
      const res = await getOrderDetail(order.orderNumber) as { success: boolean; data?: GlinkOrder };
      if (res.success && res.data) {
        setSelectedOrder(res.data);
      }
    } catch (err) {
      console.error('Lỗi lấy chi tiết đơn hàng:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!selectedOrder) return;
    try {
      const res = await cancelOrder(selectedOrder.orderNumber, cancelReason) as { success: boolean; error?: string };
      if (res.success) {
        alert(`Đã gửi yêu cầu hủy đơn ${selectedOrder.orderNumber} thành công.`);
        setShowCancelModal(false);
        setSelectedOrder(null);
        fetchOrders();
      } else {
        alert(`Lỗi khi hủy đơn: ${res.error}`);
      }
    } catch {
      alert('Không thể thực hiện hủy đơn. Vui lòng kiểm tra kết nối.');
    }
  };

  const filteredOrders = orders.filter((o) => {
    return (
      o.orderNumber.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (o.carrier && o.carrier.toLowerCase().includes(searchFilter.toLowerCase())) ||
      (o.warehouseCode && o.warehouseCode.toLowerCase().includes(searchFilter.toLowerCase()))
    );
  });

  return (
    <div className="space-y-4">
      {/* Search Header */}
      <div className="glass-panel p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search strokeWidth={1.75} className="absolute left-3 top-2.5 w-4 h-4 text-navy-300" />
          <input
            type="text"
            placeholder="Tìm theo mã đơn hàng, hãng vận chuyển..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full bg-white border border-line focus:border-navy-800 rounded-md pl-9 pr-4 py-2 text-sm text-charcoal placeholder-navy-300 outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
          {searchFilter && (
            <button onClick={() => setSearchFilter('')} className="absolute right-3 top-2.5 text-navy-300 hover:text-navy-800">✕</button>
          )}
        </div>
        <button
          onClick={fetchOrders}
          disabled={loading}
          className="flex items-center gap-2 text-xs text-navy-700 border border-line hover:border-navy-300 px-4 py-2 rounded-md bg-white hover:bg-cream transition-all disabled:opacity-40 ml-auto md:ml-0"
        >
          <RefreshCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', loading && 'animate-spin')} /> Làm mới đơn hàng
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md text-xs flex items-center gap-2">
          <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Main Grid View: Left List, Right Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Side: Order List */}
        <div className="lg:col-span-7 space-y-3 max-h-[550px] overflow-y-auto pr-1 scrollbar-thin">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="glass-panel p-4 h-20"><div className="skeleton h-full w-full" /></div>
            ))
          ) : filteredOrders.length === 0 ? (
            <div className="glass-panel p-10 text-center text-navy-600 text-sm">
              <Truck strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
              Hiện tại không có đơn hàng nào chờ xuất kho.
            </div>
          ) : (
            filteredOrders.map((order) => {
              const isSelected = selectedOrder?.orderNumber === order.orderNumber;
              return (
                <div
                  key={order.orderNumber}
                  onClick={() => handleSelectOrder(order)}
                  className={cn(
                    'glass-panel p-4 cursor-pointer transition-all',
                    isSelected
                      ? 'border-navy-800 bg-navy-50 shadow-card-hover'
                      : 'hover:border-navy-300 hover:bg-cream/60'
                  )}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-navy-800 text-sm font-semibold">{order.orderNumber}</span>
                        <span className="badge badge-wait">Chờ xuất kho</span>
                      </div>
                      <p className="text-xs text-navy-500 mt-1.5 flex items-center gap-2 flex-wrap">
                        <span>Kho: <strong className="text-navy-700">{order.warehouseCode}</strong></span>
                        <span className="text-navy-300">•</span>
                        <span>Hãng VC: <strong className="text-navy-700">{order.carrier || 'Chưa chọn'}</strong></span>
                      </p>
                    </div>
                    <span className="text-xs text-navy-600 font-medium">
                      {order.orderTime ? new Date(order.orderTime).toLocaleDateString('vi-VN') : 'Mới tạo'}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right Side: Order Detail */}
        <div className="lg:col-span-5">
          {selectedOrder ? (
            <div className="glass-panel border-navy-200 p-5 space-y-5 h-full flex flex-col justify-between">
              {detailLoading ? (
                <div className="space-y-4 py-10">
                  <div className="skeleton h-4 w-1/2" />
                  <div className="skeleton h-10 w-full" />
                  <div className="skeleton h-20 w-full" />
                  <div className="skeleton h-10 w-full" />
                </div>
              ) : (
                <>
                  <div className="space-y-4">
                    <div className="flex justify-between items-start border-b border-line pb-3">
                      <div>
                        <span className="text-[13px] text-navy-500 font-semibold">Chi Tiết Đơn Hàng WMS</span>
                        <h3 className="text-lg font-bold text-navy-800 mt-0.5">{selectedOrder.orderNumber}</h3>
                      </div>
                      <button
                        onClick={() => onAskAI(`Hãy lập báo cáo kiểm tra trạng thái và hành trình giao hàng của đơn ${selectedOrder.orderNumber}.`)}
                        className="inline-flex items-center gap-1 text-[13px] text-navy-700 border border-line hover:border-navy-800 bg-white hover:bg-cream px-2.5 py-1 rounded-md transition-colors font-medium"
                      >
                        <Sparkles strokeWidth={1.75} className="w-3 h-3" /> Tra cứu AI
                      </button>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-[13px] font-semibold text-navy-500">Người nhận hàng</h4>
                      <div className="bg-cream border border-line rounded-md p-3.5 space-y-1 text-xs text-navy-600">
                        <p className="text-navy-800 font-medium text-sm">{selectedOrder.shipTo?.name || 'Không khả dụng'}</p>
                        <p className="flex items-start gap-1.5"><MapPin strokeWidth={1.75} className="w-3.5 h-3.5 mt-0.5 shrink-0 text-navy-600" /> {selectedOrder.shipTo?.street1}</p>
                        <p>{selectedOrder.shipTo?.city}, {selectedOrder.shipTo?.state} {selectedOrder.shipTo?.zipCode}</p>
                        <p>Quốc gia: {selectedOrder.shipTo?.countryCode}</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h4 className="text-[13px] font-semibold text-navy-500">Danh mục sản phẩm</h4>
                      <div className="bg-cream border border-line rounded-md divide-y divide-line max-h-36 overflow-y-auto scrollbar-thin">
                        {selectedOrder.items && selectedOrder.items.length > 0 ? (
                          selectedOrder.items.map((item, idx) => (
                            <div key={idx} className="p-3 flex justify-between items-center text-xs">
                              <div>
                                <span className="text-navy-800 font-semibold block">{item.productCode}</span>
                                {item.productName && <span className="text-navy-600 text-[12px] block mt-0.5">{item.productName}</span>}
                              </div>
                              <span className="text-navy-800 font-bold bg-white border border-line w-8 h-7 rounded-md flex items-center justify-center">
                                ×{item.qty}
                              </span>
                            </div>
                          ))
                        ) : (
                          <p className="p-3 text-xs text-navy-600 text-center">Không có danh sách sản phẩm cụ thể.</p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-cream p-3 rounded-md border border-line">
                        <span className="text-navy-600 block text-[12px]">Đơn vị vận chuyển</span>
                        <span className="text-navy-800 font-semibold block mt-1">{selectedOrder.carrier || 'Chưa cập nhật'}</span>
                      </div>
                      <div className="bg-cream p-3 rounded-md border border-line">
                        <span className="text-navy-600 block text-[12px]">Mã Vận Đơn</span>
                        <span className="text-navy-800 font-semibold block mt-1 truncate" title={selectedOrder.trackingNumber}>
                          {selectedOrder.trackingNumber || '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-line pt-4 flex gap-3 mt-4">
                    <button
                      onClick={() => setShowCancelModal(true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 bg-white border border-red-200 hover:bg-red-600 hover:border-red-600 hover:text-white text-red-600 py-2.5 rounded-md text-xs font-semibold transition-all"
                    >
                      <X strokeWidth={2} className="w-3.5 h-3.5" /> Hủy đơn hàng
                    </button>
                    <button
                      onClick={() => onAskAI(`Hãy gửi thông báo cập nhật tình hình của đơn hàng ${selectedOrder.orderNumber} qua kênh Telegram để sếp Tiến nắm thông tin.`)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-xs font-semibold transition-all"
                    >
                      <Send strokeWidth={1.75} className="w-3.5 h-3.5" /> Báo cáo Telegram
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="glass-panel p-8 text-center text-navy-600 text-sm flex flex-col items-center justify-center h-full min-h-[300px]">
              <Truck strokeWidth={1.25} className="w-9 h-9 text-navy-200 mb-3" />
              <p>Chọn một đơn hàng ở danh sách bên trái để kiểm tra chi tiết WMS, mã vận đơn hoặc hủy đơn hàng.</p>
            </div>
          )}
        </div>
      </div>

      {/* Cancel Confirmation Modal */}
      {showCancelModal && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-900/40 backdrop-blur-sm p-4">
          <div className="bg-white border border-line rounded-xl max-w-md w-full p-6 space-y-4 shadow-navy">
            <h3 className="text-navy-800 font-bold text-base font-display">Xác Nhận Hủy Đơn Hàng</h3>
            <p className="text-xs text-navy-500 leading-relaxed">
              Bạn đang chuẩn bị gửi yêu cầu hủy đơn hàng xuất kho <strong className=" text-navy-800">{selectedOrder.orderNumber}</strong>. Hành động này không thể hoàn tác trong hệ thống WMS Glink.
            </p>

            <div className="space-y-1.5">
              <label className="text-[13px] text-navy-500 font-semibold">Lý do hủy đơn</label>
              <textarea
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                className="w-full bg-white border border-line focus:border-red-400 rounded-md px-3 py-2 text-xs text-charcoal outline-none resize-none focus:ring-2 focus:ring-red-500/10"
                rows={3}
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setShowCancelModal(false)}
                className="flex-1 bg-white border border-line hover:bg-cream text-navy-700 py-2 rounded-md text-xs font-semibold transition-colors"
              >
                Quay lại
              </button>
              <button
                onClick={handleCancelOrder}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-md text-xs font-semibold transition-colors"
              >
                Xác nhận hủy
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
