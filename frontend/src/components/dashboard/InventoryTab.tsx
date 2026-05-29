'use client';

import { useState, useEffect } from 'react';
import { StockItem } from '@/types';
import { getInventory, getLowStock } from '@/lib/api';
import { Search, RefreshCw, AlertTriangle, PackageX, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InventoryTabProps {
  onAskAI: (prompt: string) => void;
  onInventoryLoaded: (items: StockItem[]) => void;
  searchFilter: string;
  setSearchFilter: (val: string) => void;
}

export default function InventoryTab({ onAskAI, onInventoryLoaded, searchFilter, setSearchFilter }: InventoryTabProps) {
  const [items, setItems] = useState<StockItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [onlyLowStock, setOnlyLowStock] = useState<boolean>(false);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('all');

  const fetchStock = async () => {
    setLoading(true);
    setError('');
    try {
      let stockList: StockItem[] = [];
      if (onlyLowStock) {
        const res = await getLowStock(15) as { success: boolean; data?: StockItem[] };
        if (res.success && res.data) {
          stockList = res.data;
        }
      } else {
        const res = await getInventory() as { success: boolean; data?: { list?: StockItem[] } | StockItem[] };
        if (res.success && res.data) {
          const d = res.data as { list?: StockItem[] } | StockItem[];
          stockList = Array.isArray(d) ? d : (d.list ?? []);
        }
      }
      setItems(stockList);
      onInventoryLoaded(stockList);
    } catch (err) {
      console.error('Lỗi lấy tồn kho:', err);
      setError('Không thể kết nối đến hệ thống WMS để đồng bộ tồn kho.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlyLowStock]);

  const warehouses = Array.from(new Set(items.map(item => item.warehouseName))).filter(Boolean);

  const filteredItems = items.filter((item) => {
    const matchesSearch =
      item.productName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      item.productCode.toLowerCase().includes(searchFilter.toLowerCase());
    const matchesWarehouse =
      selectedWarehouse === 'all' || item.warehouseName === selectedWarehouse;
    return matchesSearch && matchesWarehouse;
  });

  return (
    <div className="space-y-4">
      {/* Search and Filters */}
      <div className="glass-panel p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search strokeWidth={1.75} className="absolute left-3 top-2.5 w-4 h-4 text-navy-300" />
          <input
            type="text"
            placeholder="Tìm theo mã sản phẩm hoặc tên..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full bg-white border border-line focus:border-navy-800 rounded-md pl-9 pr-4 py-2 text-sm text-charcoal placeholder-navy-300 outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
          {searchFilter && (
            <button
              onClick={() => setSearchFilter('')}
              className="absolute right-3 top-2.5 text-navy-300 hover:text-navy-800"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-3 items-center w-full md:w-auto">
          <select
            value={selectedWarehouse}
            onChange={(e) => setSelectedWarehouse(e.target.value)}
            className="bg-white border border-line focus:border-navy-800 rounded-md px-3 py-2 text-sm text-charcoal outline-none"
          >
            <option value="all">Tất cả kho hàng</option>
            {warehouses.map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>

          <label className="flex items-center gap-2 cursor-pointer bg-white hover:bg-cream px-4 py-2 rounded-md border border-line transition-colors">
            <input
              type="checkbox"
              checked={onlyLowStock}
              onChange={(e) => setOnlyLowStock(e.target.checked)}
              className="accent-navy-800"
            />
            <span className="text-xs text-navy-600 font-medium flex items-center gap-1">
              <AlertTriangle strokeWidth={1.75} className="w-3.5 h-3.5 text-amber-500" /> Sắp hết hàng (≤ 15)
            </span>
          </label>

          <button
            onClick={fetchStock}
            disabled={loading}
            className="bg-white hover:bg-cream text-navy-700 p-2 rounded-md border border-line hover:border-navy-300 transition-all disabled:opacity-40"
            title="Tải lại dữ liệu"
          >
            <RefreshCw strokeWidth={1.75} className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md text-xs flex items-center gap-2">
          <AlertTriangle strokeWidth={1.75} className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {/* Grid List Table */}
      <div className="glass-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-cream border-b border-line">
                <th className="px-5 py-3.5 text-[13px] font-semibold text-navy-700">Thông tin sản phẩm</th>
                <th className="px-4 py-3.5 text-[13px] font-semibold text-navy-700">Mã hàng (SKU)</th>
                <th className="px-4 py-3.5 text-[13px] font-semibold text-navy-700">Kho hàng</th>
                <th className="px-4 py-3.5 text-[13px] font-semibold text-navy-700 text-center">Tổng tồn</th>
                <th className="px-4 py-3.5 text-[13px] font-semibold text-navy-700 text-center">Khả dụng</th>
                <th className="px-4 py-3.5 text-[13px] font-semibold text-navy-700 text-center">Đang về</th>
                <th className="px-5 py-3.5 text-[13px] font-semibold text-navy-700 text-center">Hành động</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-5 py-4"><div className="skeleton h-4 w-48" /></td>
                    <td className="px-4 py-4"><div className="skeleton h-4 w-24" /></td>
                    <td className="px-4 py-4"><div className="skeleton h-4 w-28" /></td>
                    <td className="px-4 py-4"><div className="skeleton h-4 w-10 mx-auto" /></td>
                    <td className="px-4 py-4"><div className="skeleton h-4 w-10 mx-auto" /></td>
                    <td className="px-4 py-4"><div className="skeleton h-4 w-10 mx-auto" /></td>
                    <td className="px-5 py-4"><div className="skeleton h-8 w-20 mx-auto" /></td>
                  </tr>
                ))
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-sm text-navy-600">
                    <PackageX strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
                    Không tìm thấy sản phẩm nào khớp với điều kiện.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isLow = item.availableQty <= 15;
                  const isCritical = item.availableQty <= 5;

                  return (
                    <tr key={item.productCode} className="hover:bg-cream/60 transition-colors">
                      <td className="px-5 py-4">
                        <div className="flex flex-col">
                          <span className="text-navy-800 text-sm font-medium leading-normal">{item.productName}</span>
                          {item.damagedQty > 0 && (
                            <span className="text-[12px] text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded mt-1.5 w-max">
                              Hỏng: {item.damagedQty} cái
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-xs text-navy-600 bg-cream border border-line px-2 py-1 rounded">
                          {item.productCode}
                        </span>
                      </td>
                      <td className="px-4 py-4">
                        <span className="text-xs text-navy-500 font-medium">
                          {item.warehouseName || item.warehouseCode}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className="text-sm font-semibold text-navy-800">{item.totalQty}</span>
                      </td>
                      <td className="px-4 py-4 text-center">
                        <span className={cn(
                          'text-sm font-bold',
                          isCritical ? 'text-red-600' : isLow ? 'text-amber-600' : 'text-green-600'
                        )}>
                          {item.availableQty}
                        </span>
                        {item.frozenQty > 0 && (
                          <div className="text-[12px] text-navy-600">Đặt trước: {item.frozenQty}</div>
                        )}
                      </td>
                      <td className="px-4 py-4 text-center">
                        {item.onwayQty > 0 ? (
                          <span className="text-xs text-blue-700 font-medium bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                            +{item.onwayQty}
                          </span>
                        ) : (
                          <span className="text-xs text-navy-300">—</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-center">
                        <button
                          onClick={() =>
                            onAskAI(`Hãy phân tích tình trạng tồn kho, mức độ tiêu thụ và lập kế hoạch nhập hàng chi tiết cho sản phẩm ${item.productCode} (${item.productName}).`)
                          }
                          className="inline-flex items-center gap-1 text-[13px] text-navy-700 border border-line hover:border-navy-800 bg-white hover:bg-navy-800 hover:text-white px-3 py-1.5 rounded-md transition-all font-semibold"
                        >
                          <Sparkles strokeWidth={1.75} className="w-3 h-3" /> Hỏi AI
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-cream border-t border-line px-5 py-3 flex justify-between items-center text-xs text-navy-600">
          <span>Hiển thị <strong className="text-navy-700">{filteredItems.length}</strong> sản phẩm</span>
          <span>Hệ thống WMS Glink · Q-ERP</span>
        </div>
      </div>
    </div>
  );
}
