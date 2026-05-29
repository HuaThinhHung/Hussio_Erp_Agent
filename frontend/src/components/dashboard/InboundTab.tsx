'use client';

import { useState, useEffect } from 'react';
import { GlinkAsn } from '@/types';
import { getInboundOrders, createInboundOrder, cancelInboundOrder } from '@/lib/api';
import { RefreshCw, Shuffle, Plus, X, Inbox, AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InboundTabProps {
  onAskAI: (prompt: string) => void;
}

export default function InboundTab({ onAskAI }: InboundTabProps) {
  const [asns, setAsns] = useState<GlinkAsn[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  // Form states for creating ASN
  const [warehouseCode, setWarehouseCode] = useState<string>('HUSSIO_01');
  const [asnNumber, setAsnNumber] = useState<string>('');
  const [expectedDate, setExpectedDate] = useState<string>('');
  const [remark, setRemark] = useState<string>('Nhập hàng áo sơ mi nam HUSSIO');
  const [items, setItems] = useState<Array<{ productCode: string; expectedQty: number }>>([
    { productCode: '', expectedQty: 50 },
  ]);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const fetchAsns = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getInboundOrders() as { success: boolean; data?: { list?: GlinkAsn[]; } | GlinkAsn[] };
      if (res.success && res.data) {
        const data = res.data as { list?: GlinkAsn[] } | GlinkAsn[];
        setAsns(Array.isArray(data) ? data : (data.list ?? []));
      }
    } catch (err) {
      console.error('Lỗi lấy đơn nhập ASN:', err);
      setError('Không thể lấy danh sách đơn nhập ASN từ WMS.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAsns();
    generateAsnNumber();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const generateAsnNumber = () => {
    const timestamp = Date.now().toString().slice(-6);
    const random = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
    setAsnNumber(`ASN-${timestamp}${random}`);
  };

  const handleAddItemField = () => {
    setItems([...items, { productCode: '', expectedQty: 50 }]);
  };

  const handleRemoveItemField = (idx: number) => {
    if (items.length === 1) return;
    setItems(items.filter((_, i) => i !== idx));
  };

  const handleItemChange = (idx: number, field: 'productCode' | 'expectedQty', value: string | number) => {
    const updated = [...items];
    if (field === 'productCode') {
      updated[idx].productCode = value as string;
    } else {
      updated[idx].expectedQty = Number(value);
    }
    setItems(updated);
  };

  const handleCreateAsn = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter(item => item.productCode.trim());
    if (validItems.length === 0) {
      alert('Vui lòng nhập ít nhất một mã sản phẩm hợp lệ.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        warehouseCode,
        asnNumber,
        expectedDate: expectedDate || undefined,
        items: validItems,
        remark: remark || undefined,
      };

      const res = await createInboundOrder(payload) as { success: boolean; error?: string };
      if (res.success) {
        alert(`Tạo đơn nhập ASN ${asnNumber} thành công!`);
        generateAsnNumber();
        setItems([{ productCode: '', expectedQty: 50 }]);
        setExpectedDate('');
        fetchAsns();
        onAskAI(`Tôi vừa tạo đơn nhập hàng ASN ${payload.asnNumber} vào kho ${payload.warehouseCode}. Hãy phân tích lại kế hoạch nhập kho và thông báo Telegram cập nhật.`);
      } else {
        alert(`Không thể tạo ASN: ${res.error}`);
      }
    } catch (err) {
      console.error(err);
      alert('Gửi yêu cầu thất bại. Vui lòng kiểm tra lại cấu hình kết nối.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAsn = async (num: string) => {
    if (!confirm(`Bạn có chắc muốn hủy đơn nhập ASN ${num}?`)) return;
    try {
      const res = await cancelInboundOrder(num, 'Người dùng yêu cầu hủy') as { success: boolean; error?: string };
      if (res.success) {
        alert(`Đã hủy ASN ${num} thành công.`);
        fetchAsns();
      } else {
        alert(`Không thể hủy: ${res.error}`);
      }
    } catch (err) {
      alert('Thao tác hủy ASN thất bại. Kiểm tra kết nối.');
    }
  };

  const getAsnBadge = (status: string) => {
    const map: Record<string, string> = {
      CREATED: 'badge badge-shipped',
      RECEIVED: 'badge badge-wait',
      COMPLETED: 'badge badge-done',
      CANCELLED: 'badge badge-cancel',
    };
    return map[status] ?? 'badge badge-info';
  };

  const translateAsnStatus = (status: string) => {
    const map: Record<string, string> = {
      CREATED: 'Mới tạo', RECEIVED: 'Đang nhận', COMPLETED: 'Hoàn thành', CANCELLED: 'Đã hủy',
    };
    return map[status] ?? status;
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: ASN list */}
      <div className="lg:col-span-7 space-y-4">
        <div className="glass-panel p-4 flex justify-between items-center">
          <div>
            <h3 className="font-semibold text-navy-800 text-base font-display">Quản Lý Nhập Kho WMS</h3>
            <p className="text-xs text-navy-600 mt-0.5">Theo dõi lịch trình các lô hàng nhập khẩu</p>
          </div>
          <button
            onClick={fetchAsns}
            disabled={loading}
            className="flex items-center gap-1.5 text-xs text-navy-700 border border-line hover:border-navy-300 px-3 py-1.5 rounded-md bg-white hover:bg-cream transition-colors"
          >
            <RefreshCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', loading && 'animate-spin')} /> Làm mới
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md text-xs flex items-center gap-2">
            <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        <div className="glass-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-cream border-b border-line">
                  <th className="px-5 py-3 text-[13px] font-semibold text-navy-700">Mã ASN</th>
                  <th className="px-4 py-3 text-[13px] font-semibold text-navy-700">Kho</th>
                  <th className="px-4 py-3 text-[13px] font-semibold text-navy-700">Trạng thái</th>
                  <th className="px-4 py-3 text-[13px] font-semibold text-navy-700 text-center">Dự kiến</th>
                  <th className="px-5 py-3 text-[13px] font-semibold text-navy-700 text-center">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-xs">
                {loading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-5 py-3"><div className="skeleton h-3.5 w-24" /></td>
                      <td className="px-4 py-3"><div className="skeleton h-3.5 w-16" /></td>
                      <td className="px-4 py-3"><div className="skeleton h-3.5 w-20" /></td>
                      <td className="px-4 py-3"><div className="skeleton h-3.5 w-16 mx-auto" /></td>
                      <td className="px-5 py-3"><div className="skeleton h-7 w-16 mx-auto" /></td>
                    </tr>
                  ))
                ) : asns.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-10 text-navy-600 text-sm">
                      <Inbox strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
                      Chưa có đơn nhập kho ASN nào được thiết lập.
                    </td>
                  </tr>
                ) : (
                  asns.map((asn) => (
                    <tr key={asn.asnNumber} className="hover:bg-cream/60 transition-colors">
                      <td className="px-5 py-3.5">
                        <span className="font-semibold text-navy-800">{asn.asnNumber}</span>
                        {asn.items && (
                          <div className="text-[12px] text-navy-600 mt-1 max-w-[200px] truncate">
                            Mã: {asn.items.map(it => `${it.productCode} (${it.expectedQty})`).join(', ')}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-navy-600">{asn.warehouseCode}</td>
                      <td className="px-4 py-3.5">
                        <span className={getAsnBadge(asn.asnStatus)}>{translateAsnStatus(asn.asnStatus)}</span>
                      </td>
                      <td className="px-4 py-3.5 text-center text-navy-500">
                        {asn.expectedDate ? new Date(asn.expectedDate).toLocaleDateString('vi-VN') : '—'}
                      </td>
                      <td className="px-5 py-3.5 text-center">
                        {asn.asnStatus === 'CREATED' ? (
                          <button
                            onClick={() => handleCancelAsn(asn.asnNumber)}
                            className="bg-white border border-red-200 hover:bg-red-600 hover:border-red-600 text-red-600 hover:text-white px-2.5 py-1 rounded-md text-[12px] font-semibold transition-colors"
                          >
                            Hủy
                          </button>
                        ) : (
                          <span className="text-navy-300">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right: ASN creation form */}
      <div className="lg:col-span-5">
        <div className="glass-panel border-navy-200 p-5 space-y-4">
          <div>
            <span className="text-[13px] text-navy-500 font-semibold">Tác vụ WMS</span>
            <h3 className="text-base font-bold text-navy-800 mt-0.5">Tạo Lô Hàng Nhập Kho (ASN)</h3>
          </div>

          <form onSubmit={handleCreateAsn} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[12px] text-navy-500 font-semibold">Mã Kho Hàng</label>
                <select
                  value={warehouseCode}
                  onChange={(e) => setWarehouseCode(e.target.value)}
                  className="w-full bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none"
                >
                  <option value="HUSSIO_01">HUSSIO_01 (Kho chính)</option>
                  <option value="MY-MAIN">MY-MAIN (Malaysia)</option>
                  <option value="SG-HUB">SG-HUB (Singapore)</option>
                  <option value="VN-HCM">VN-HCM (Sài Gòn)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] text-navy-500 font-semibold">Số Đơn ASN</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    required
                    value={asnNumber}
                    onChange={(e) => setAsnNumber(e.target.value)}
                    className="w-full bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none"
                  />
                  <button
                    type="button"
                    onClick={generateAsnNumber}
                    className="bg-white hover:bg-cream text-navy-700 border border-line px-2 rounded-md transition-colors"
                    title="Tạo mã ngẫu nhiên"
                  >
                    <Shuffle strokeWidth={1.75} className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12px] text-navy-500 font-semibold">Ngày Dự Kiến Đến Kho</label>
              <input
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
                className="w-full bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <label className="text-[12px] text-navy-500 font-semibold">Danh Sách Mã Hàng (Items)</label>
                <button type="button" onClick={handleAddItemField} className="inline-flex items-center gap-1 text-[12px] text-navy-700 hover:text-navy-900 font-medium">
                  <Plus strokeWidth={2} className="w-3 h-3" /> Thêm sản phẩm
                </button>
              </div>

              <div className="space-y-2 max-h-36 overflow-y-auto pr-1 scrollbar-thin">
                {items.map((item, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      type="text"
                      placeholder="Mã sản phẩm (vd: 449-1)"
                      required
                      value={item.productCode}
                      onChange={(e) => handleItemChange(idx, 'productCode', e.target.value)}
                      className="flex-1 bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none"
                    />
                    <input
                      type="number"
                      placeholder="SL"
                      min={1}
                      required
                      value={item.expectedQty}
                      onChange={(e) => handleItemChange(idx, 'expectedQty', e.target.value)}
                      className="w-16 bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none text-center"
                    />
                    {items.length > 1 && (
                      <button type="button" onClick={() => handleRemoveItemField(idx)} className="text-navy-300 hover:text-red-500 transition-colors">
                        <X strokeWidth={2} className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12px] text-navy-500 font-semibold">Ghi chú (Remark)</label>
              <textarea
                value={remark}
                onChange={(e) => setRemark(e.target.value)}
                className="w-full bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-xs text-charcoal outline-none resize-none"
                rows={2}
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full bg-navy-800 hover:bg-navy-700 text-white py-2.5 rounded-md text-xs font-semibold transition-all disabled:opacity-60"
            >
              {submitting ? 'Đang tạo ASN...' : 'Tạo Đơn Nhập ASN'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
