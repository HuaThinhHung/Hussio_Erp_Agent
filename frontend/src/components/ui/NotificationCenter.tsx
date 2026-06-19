'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCircle2, AlertTriangle, XCircle, Clock } from '@/components/ui/icons';
import { getInventoryAnalysis, getScrapeLog, ScrapeLogEntry } from '@/lib/api';
import { cn } from '@/lib/utils';

interface Notification {
  id: string;
  type: 'warning' | 'error' | 'info' | 'success';
  title: string;
  body: string;
  time: string;
}

export default function NotificationCenter() {
  const [open, setOpen]         = useState(false);
  const [notifs, setNotifs]     = useState<Notification[]>([]);
  const [unread, setUnread]     = useState(0);
  const [mounted, setMounted]   = useState(false);
  const btnRef                  = useRef<HTMLButtonElement>(null);
  const panelRef                = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);

  const build = async () => {
    const items: Notification[] = [];
    const now = new Date().toLocaleTimeString('vi-VN');

    const invRes = await getInventoryAnalysis();
    if (invRes?.success && invRes.data) {
      const d = invRes.data;
      if (d.lowStockCount > 0) {
        items.push({
          id: 'low-stock',
          type: d.lowStockCount >= 10 ? 'error' : 'warning',
          title: `${d.lowStockCount} SKU sắp hết hàng`,
          body: `Tổng ${d.totalSkus} SKU · ${d.slowCount} bán chậm · ${d.hotCount} bán chạy`,
          time: now,
        });
      }
      if (d.slowCount > 0) {
        const pct = d.deadStockPct ?? 0;
        if (pct > 20) {
          items.push({
            id: 'dead-stock',
            type: 'warning',
            title: `Vốn đọng ${pct}% tồn kho`,
            body: `${d.slowCount} mã bán chậm — nên xem xét giảm giá / xả hàng`,
            time: now,
          });
        }
      }
      if (d.lowStockCount === 0 && d.slowCount === 0) {
        items.push({
          id: 'stock-ok',
          type: 'success',
          title: 'Tồn kho ổn định',
          body: `${d.totalSkus} SKU — không có cảnh báo khẩn cấp`,
          time: now,
        });
      }
    }

    const logRes = await getScrapeLog();
    if (logRes?.success && logRes.data?.length > 0) {
      const last = logRes.data[0];
      const lastTime = new Date(last.ts).toLocaleString('vi-VN');
      if (!last.success) {
        items.push({
          id: 'scrape-fail',
          type: 'error',
          title: 'Quét Q-ERP thất bại',
          body: last.errors[0] ?? 'Lỗi không xác định',
          time: lastTime,
        });
      } else {
        items.push({
          id: 'scrape-ok',
          type: 'info',
          title: `Quét thành công — ${last.skuCount.toLocaleString('vi-VN')} SKU`,
          body: `Lần cuối: ${lastTime}${last.durationMs ? ` · ${Math.round(last.durationMs / 1000)}s` : ''}`,
          time: lastTime,
        });
      }
    } else {
      items.push({
        id: 'scrape-none',
        type: 'info',
        title: 'Chưa có lịch sử quét',
        body: 'Bấm "Quét ngay" trên Dashboard để lấy dữ liệu tồn kho',
        time: now,
      });
    }

    setNotifs(items);
    setUnread(items.filter((n) => n.type === 'error' || n.type === 'warning').length);
  };

  useEffect(() => {
    build();
    const iv = setInterval(build, 5 * 60 * 1000);
    return () => clearInterval(iv);
  }, []);

  // Đóng khi click ngoài cả button lẫn panel (portal)
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        btnRef.current?.contains(e.target as Node) ||
        panelRef.current?.contains(e.target as Node)
      ) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const iconFor = (type: Notification['type']) => {
    if (type === 'success') return <CheckCircle2 strokeWidth={1.75} className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
    if (type === 'error')   return <XCircle      strokeWidth={1.75} className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />;
    if (type === 'warning') return <AlertTriangle strokeWidth={1.75} className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
    return <Clock strokeWidth={1.75} className="w-4 h-4 text-[#70707d] shrink-0 mt-0.5" />;
  };

  // Panel được render vào document.body qua portal — thoát hoàn toàn khỏi stacking context
  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Thông báo hệ thống"
      className="fixed right-4 top-16 w-80 bg-[#1e1e2a] border border-white/10 rounded-xl shadow-[0_10px_30px_rgba(0,0,0,.35)] z-[9999] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <h3 className="text-[13px] font-bold font-display text-[#ededf3]">Thông báo hệ thống</h3>
        <span className="text-[11px] text-[#70707d]">Tự cập nhật mỗi 5 phút</span>
      </div>
      <div className="max-h-80 overflow-y-auto divide-y divide-white/10">
        {notifs.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm text-[#c3c3cc]">Đang tải...</div>
        ) : (
          notifs.map((n) => (
            <div key={n.id} className={cn(
              'px-4 py-3 flex gap-3',
              n.type === 'error'   && 'bg-rose-500/15',
              n.type === 'warning' && 'bg-amber-500/15',
              n.type === 'success' && 'bg-emerald-500/15',
            )}>
              {iconFor(n.type)}
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-[#ededf3] leading-tight">{n.title}</p>
                <p className="text-[12px] text-[#c3c3cc] mt-0.5 leading-snug">{n.body}</p>
                <p className="text-[11px] text-[#70707d] mt-1">{n.time}</p>
              </div>
            </div>
          ))
        )}
      </div>
      <div className="px-4 py-2 border-t border-white/10">
        <button onClick={build} className="text-[12px] text-[#c3c3cc] hover:text-[#ededf3] transition-colors">
          Làm mới ngay
        </button>
      </div>
    </div>
  );

  return (
    <>
      <button
        ref={btnRef}
        onClick={() => { setOpen(!open); if (!open) setUnread(0); }}
        className="relative w-8 h-8 flex items-center justify-center rounded-md hover:bg-[#272735] border border-transparent hover:border-white/10 transition-colors"
        title="Thông báo"
        aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo hệ thống'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell strokeWidth={1.75} className="w-4 h-4 text-[#c3c3cc]" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 bg-rose-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {/* Portal: render vào document.body, thoát khỏi mọi stacking context */}
      {open && mounted && createPortal(panel, document.body)}
    </>
  );
}
