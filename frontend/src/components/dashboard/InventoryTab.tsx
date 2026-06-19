'use client';

import { useState, useEffect } from 'react';
import { getInventoryFull, AnalysisItem, StockTag } from '@/lib/api';
import { Search, AlertTriangle, PackageX, Sparkles, Boxes, X } from '@/components/ui/icons';
import QerpConnect from './QerpConnect';
import { cn } from '@/lib/utils';

interface InventoryTabProps {
  onAskAI: (prompt: string) => void;
  onInventoryLoaded?: (lowStockCount: number) => void;
  searchFilter: string;
  setSearchFilter: (val: string) => void;
}

const numVN = (n: number) => (n ?? 0).toLocaleString('vi-VN');
const fmtDays = (d: number) => (!d || d >= 999 ? '—' : `${numVN(Math.round(d))} ngày`);

const TAG_META: Record<StockTag, { label: string; cls: string }> = {
  hot:    { label: 'Bán chạy',    cls: 'bg-emerald-50 text-emerald-700 border border-emerald-200' },
  new:    { label: 'Hàng mới',    cls: 'bg-sky-50 text-sky-700 border border-sky-200' },
  slow:   { label: 'Bán chậm',    cls: 'bg-rose-50 text-rose-700 border border-rose-200' },
  low:    { label: 'Sắp hết',     cls: 'bg-amber-50 text-amber-700 border border-amber-200' },
  normal: { label: 'Bình thường', cls: 'bg-navy-50 text-navy-600 border border-line' },
};

const FILTERS: Array<{ key: 'all' | StockTag; label: string }> = [
  { key: 'all', label: 'Tất cả' },
  { key: 'hot', label: 'Bán chạy' },
  { key: 'new', label: 'Hàng mới' },
  { key: 'low', label: 'Sắp hết' },
  { key: 'slow', label: 'Bán chậm' },
];

export default function InventoryTab({ onAskAI, onInventoryLoaded, searchFilter, setSearchFilter }: InventoryTabProps) {
  const [items, setItems]   = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasData, setHasData] = useState(true);
  const [tag, setTag]       = useState<'all' | StockTag>('all');
  const [warehouse, setWarehouse] = useState('all');

  const fetchStock = async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getInventoryFull();
    if (res?.success && res.data) {
      setItems(res.data.items);
      setHasData(true);
      onInventoryLoaded?.(res.data.lowStockCount);
    } else {
      setItems([]);
      setHasData(false);
    }
    if (!quiet) setLoading(false);
  };

  // Realtime: làm mới tồn kho mỗi 5 phút + khi quay lại tab (snapshot quét mỗi 2h)
  useEffect(() => {
    fetchStock();
    const iv = setInterval(() => fetchStock(true), 5 * 60 * 1000);
    const onFocus = () => fetchStock(true);
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(iv); window.removeEventListener('focus', onFocus); };
    /* eslint-disable-next-line react-hooks/exhaustive-deps */
  }, []);

  const filtered = items.filter((it) => {
    const q = searchFilter.toLowerCase();
    const matchSearch = !q || it.productName.toLowerCase().includes(q) || it.productCode.toLowerCase().includes(q);
    const matchTag = tag === 'all' || it.tag === tag;
    return matchSearch && matchTag;
  });

  return (
    <div className="space-y-5">
      <QerpConnect onScraped={() => fetchStock(true)} />

      {/* Tìm kiếm + lọc */}
      <div className="glass-panel p-4 flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative w-full lg:w-80">
          <Search strokeWidth={1.75} className="absolute left-3 top-2.5 w-4 h-4 text-navy-300" />
          <input
            type="text"
            placeholder="Tìm theo mã hoặc tên sản phẩm..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            className="w-full bg-white border border-line focus:border-navy-800 rounded-md pl-9 pr-8 py-2 text-sm text-charcoal placeholder-navy-300 outline-none transition-all focus:ring-2 focus:ring-navy-800/10"
          />
          {searchFilter && (
            <button onClick={() => setSearchFilter('')} aria-label="Xóa tìm kiếm" className="absolute right-3 top-2.5 text-navy-500 hover:text-navy-800 transition-colors"><X strokeWidth={1.75} className="w-4 h-4" /></button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5 items-center">
          {FILTERS.map((f) => (
            <button key={f.key} onClick={() => setTag(f.key)}
              className={cn('px-3 py-1.5 rounded-md text-xs font-semibold border transition-all',
                tag === f.key ? 'bg-navy-800 text-white border-navy-800' : 'bg-white text-navy-600 border-line hover:border-navy-300')}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Bảng tồn kho */}
      <div className="glass-panel overflow-hidden">
        {/* ── Desktop: bảng ──────────────────────────────── */}
        <div className="hidden md:block overflow-x-auto max-h-[calc(100dvh-300px)] overflow-y-auto scrollbar-thin">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="bg-cream border-b border-line">
                <th className="px-5 py-3 text-[13px] font-semibold text-navy-700">Sản phẩm</th>
                <th className="px-4 py-3 text-[13px] font-semibold text-navy-700">Mã (SKU)</th>
                <th className="px-4 py-3 text-[13px] font-semibold text-navy-700 text-center">Tồn / Khả dụng</th>
                <th className="px-4 py-3 text-[13px] font-semibold text-navy-700 text-center">Bán/ngày</th>
                <th className="px-4 py-3 text-[13px] font-semibold text-navy-700 text-center">Còn bán</th>
                <th className="px-4 py-3 text-[13px] font-semibold text-navy-700 text-center">Nhãn</th>
                <th className="px-5 py-3 text-[13px] font-semibold text-navy-700 text-center">AI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-5 py-3.5"><div className="skeleton h-4 w-48" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton h-4 w-20" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton h-4 w-16 mx-auto" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton h-4 w-10 mx-auto" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton h-4 w-12 mx-auto" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton h-5 w-16 mx-auto rounded-full" /></td>
                    <td className="px-5 py-3.5"><div className="skeleton h-7 w-14 mx-auto" /></td>
                  </tr>
                ))
              ) : !hasData ? (
                <tr><td colSpan={7} className="text-center py-12 text-sm text-navy-600">
                  <Boxes strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
                  Chưa có dữ liệu tồn kho. Dùng thanh phía trên: <strong>Đăng nhập Q-ERP</strong> rồi <strong>Quét ngay</strong>.
                </td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-12 text-sm text-navy-600">
                  <PackageX strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
                  Không có sản phẩm khớp điều kiện.
                </td></tr>
              ) : (
                filtered.slice(0, 600).map((it, idx) => {
                  const isCritical = it.availableQty <= 0;
                  const isLow = it.tag === 'low';
                  return (
                    <tr key={it.productCode + idx} className="hover:bg-cream/60 transition-colors">
                      <td className="px-5 py-3">
                        <div className="text-navy-800 text-sm font-medium leading-snug max-w-[280px] truncate" title={it.productName}>{it.productName}</div>
                        {(it.color || it.size) && (
                          <div className="text-[12px] text-navy-500 mt-0.5">{[it.color, it.size].filter(Boolean).join(' · ')}</div>
                        )}
                      </td>
                      <td className="px-4 py-3"><span className="text-xs text-navy-600 bg-cream border border-line px-2 py-1 rounded">{it.productCode}</span></td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-sm font-semibold text-navy-800">{numVN(it.totalQty)}</span>
                        <span className="text-navy-300"> / </span>
                        <span className={cn('text-sm font-bold', isCritical ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-emerald-600')}>{numVN(it.availableQty)}</span>
                        {it.onwayQty > 0 && <div className="text-[12px] text-sky-700">+{numVN(it.onwayQty)} đang về</div>}
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-navy-700">{it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'}</td>
                      <td className="px-4 py-3 text-center text-sm text-navy-600">{fmtDays(it.daysLeft)}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={cn('inline-block text-[10px] font-bold px-2 py-0.5 rounded-full', TAG_META[it.tag].cls)}>{TAG_META[it.tag].label}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <button
                          onClick={() => onAskAI(`Phân tích tồn kho & kế hoạch nhập cho mã ${it.productCode} (${it.productName}): tồn ${it.availableQty}, bán ${it.avgDailySales.toFixed(1)}/ngày, còn ~${Math.round(it.daysLeft)} ngày.`)}
                          className="inline-flex items-center gap-1 text-[12px] text-navy-700 border border-line hover:border-navy-800 bg-white hover:bg-navy-800 hover:text-white px-2.5 py-1.5 rounded-md transition-all font-semibold">
                          <Sparkles strokeWidth={1.75} className="w-3 h-3" /> Hỏi
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* ── Mobile: thẻ xếp dọc ────────────────────────── */}
        <div className="md:hidden divide-y divide-line max-h-[calc(100dvh-280px)] overflow-y-auto scrollbar-thin">
          {loading ? (
            Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2">
                <div className="skeleton h-4 w-44" />
                <div className="skeleton h-3 w-24" />
                <div className="skeleton h-9 w-full rounded-md" />
              </div>
            ))
          ) : !hasData ? (
            <div className="text-center py-12 px-5 text-sm text-navy-600">
              <Boxes strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
              Chưa có dữ liệu tồn kho. Dùng thanh phía trên: <strong>Đăng nhập Q-ERP</strong> rồi <strong>Quét ngay</strong>.
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 px-5 text-sm text-navy-600">
              <PackageX strokeWidth={1.25} className="w-8 h-8 mx-auto mb-2 text-navy-200" />
              Không có sản phẩm khớp điều kiện.
            </div>
          ) : (
            filtered.slice(0, 600).map((it, idx) => {
              const isCritical = it.availableQty <= 0;
              const isLow = it.tag === 'low';
              return (
                <div key={it.productCode + idx} className="p-4 active:bg-cream/60">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                      <div className="text-navy-800 text-sm font-semibold leading-snug truncate" title={it.productName}>{it.productName}</div>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-[11px] text-navy-600 bg-cream border border-line px-2 py-0.5 rounded">{it.productCode}</span>
                        {(it.color || it.size) && (
                          <span className="text-[11px] text-navy-500">{[it.color, it.size].filter(Boolean).join(' · ')}</span>
                        )}
                      </div>
                    </div>
                    <span className={cn('shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full', TAG_META[it.tag].cls)}>{TAG_META[it.tag].label}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center mb-3">
                    <div className="bg-cream/60 rounded-md py-1.5 px-1">
                      <div className="text-[10px] text-navy-500">Tồn / Khả dụng</div>
                      <div className="text-sm font-bold leading-tight mt-0.5">
                        <span className="text-navy-800">{numVN(it.totalQty)}</span>
                        <span className="text-navy-300"> / </span>
                        <span className={cn(isCritical ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-emerald-600')}>{numVN(it.availableQty)}</span>
                      </div>
                      {it.onwayQty > 0 && <div className="text-[10px] text-sky-700">+{numVN(it.onwayQty)} về</div>}
                    </div>
                    <div className="bg-cream/60 rounded-md py-1.5 px-1">
                      <div className="text-[10px] text-navy-500">Bán/ngày</div>
                      <div className="text-sm font-semibold text-navy-700 mt-0.5">{it.avgDailySales ? it.avgDailySales.toFixed(1) : '0'}</div>
                    </div>
                    <div className="bg-cream/60 rounded-md py-1.5 px-1">
                      <div className="text-[10px] text-navy-500">Còn bán</div>
                      <div className="text-sm font-semibold text-navy-600 mt-0.5">{fmtDays(it.daysLeft)}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => onAskAI(`Phân tích tồn kho & kế hoạch nhập cho mã ${it.productCode} (${it.productName}): tồn ${it.availableQty}, bán ${it.avgDailySales.toFixed(1)}/ngày, còn ~${Math.round(it.daysLeft)} ngày.`)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-[12px] text-navy-700 border border-line hover:border-navy-800 bg-white hover:bg-navy-800 hover:text-white px-3 py-2 rounded-md transition-all font-semibold">
                    <Sparkles strokeWidth={1.75} className="w-3.5 h-3.5" /> Hỏi AI về mã này
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="bg-cream border-t border-line px-5 py-3 flex justify-between items-center text-xs text-navy-600">
          <span>Hiển thị <strong className="text-navy-700">{numVN(filtered.length)}</strong> / {numVN(items.length)} mã{filtered.length > 600 ? ' (xem 600 đầu)' : ''}</span>
          <span>Tồn kho Q-ERP · cập nhật theo lần quét gần nhất</span>
        </div>
      </div>
    </div>
  );
}
