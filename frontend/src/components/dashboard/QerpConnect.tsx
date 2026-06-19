'use client';

import { useState, useEffect, useRef } from 'react';
import { RotateCw, LogIn, CheckCircle2, AlertTriangle, Loader2 } from '@/components/ui/icons';
import { getQerpStatus, startQerpLoginApi, scrapeInventoryNow, QerpStatus } from '@/lib/api';
import { cn } from '@/lib/utils';

interface QerpConnectProps {
  /** Gọi sau khi quét xong để màn hình cha tải lại dữ liệu */
  onScraped?: () => void;
}

export default function QerpConnect({ onScraped }: QerpConnectProps) {
  const [status, setStatus]   = useState<QerpStatus | null>(null);
  const [scraping, setScraping] = useState(false);
  const [msg, setMsg]         = useState('');
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = async () => {
    const res = await getQerpStatus();
    if (res?.success) setStatus(res.data);
    return res?.data ?? null;
  };

  useEffect(() => {
    load();
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, []);

  // Poll khi đang chờ đăng nhập
  const startPolling = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const d = await load();
      if (d && d.loginState !== 'waiting') {
        if (pollRef.current) clearInterval(pollRef.current);
        setMsg(d.hasAuth ? 'Đã kết nối Q-ERP. Bấm "Quét ngay" để lấy tồn kho.' : d.loginMessage);
      }
    }, 3000);
  };

  const handleLogin = async () => {
    setMsg('Đang mở cửa sổ Chrome trên máy chủ để đăng nhập...');
    try {
      const res = await startQerpLoginApi();
      setMsg(res.data?.message || 'Đã mở cửa sổ đăng nhập trên máy chủ.');
      await load();
      startPolling();
    } catch {
      setMsg('Không mở được cửa sổ đăng nhập. Kiểm tra máy chủ đang chạy.');
    }
  };

  const handleScrape = async () => {
    setScraping(true);
    setMsg('Đang quét tồn kho Q-ERP (cửa sổ Chrome sẽ hiện trên máy chủ ~30 giây)...');
    try {
      const res = await scrapeInventoryNow();
      if (res.success) { setMsg('Đã quét xong tồn kho.'); await load(); onScraped?.(); }
      else setMsg(`Quét lỗi: ${res.error || 'cần đăng nhập Q-ERP trước.'}`);
    } catch {
      setMsg('Quét lỗi — có thể phiên Q-ERP đã hết hạn. Bấm "Đăng nhập Q-ERP".');
    } finally { setScraping(false); }
  };

  const waiting   = status?.loginState === 'waiting';
  const connected = !!status?.hasAuth;
  const lastScrape = status?.lastScrapeAt
    ? new Date(status.lastScrapeAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="glass-panel px-4 py-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Trạng thái */}
        <div className="flex items-center gap-2.5 min-w-0">
          {waiting ? (
            <Loader2 strokeWidth={2} className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
          ) : connected ? (
            <CheckCircle2 strokeWidth={2} className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle strokeWidth={2} className="w-4 h-4 text-amber-400 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-[#ededf3] leading-tight">
              {waiting ? 'Đang chờ đăng nhập Q-ERP…' : connected ? 'Q-ERP đã kết nối' : 'Q-ERP chưa kết nối'}
            </div>
            <div className="text-[12px] text-[#c3c3cc] leading-tight mt-0.5 truncate">
              {msg
                ? msg
                : connected
                  ? (lastScrape ? `Lần quét gần nhất: ${lastScrape} · ${status?.totalSkus ?? 0} mã` : 'Chưa quét lần nào — bấm "Quét ngay".')
                  : 'Bấm "Đăng nhập Q-ERP" (cửa sổ Chrome mở trên máy chủ) rồi đăng nhập 1 lần.'}
            </div>
          </div>
        </div>

        {/* Nút thao tác */}
        <div className="flex items-center gap-2 shrink-0">
          {connected && (
            <button onClick={handleScrape} disabled={scraping || waiting}
              className={cn('inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-all bg-[#5266eb] text-white hover:brightness-110', (scraping || waiting) && 'opacity-60 cursor-not-allowed')}>
              <RotateCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', scraping && 'animate-spin')} /> {scraping ? 'Đang quét…' : 'Quét ngay'}
            </button>
          )}
          <button onClick={handleLogin} disabled={waiting}
            className={cn('inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-all border', connected ? 'border-white/15 text-[#ededf3] hover:bg-[#272735]' : 'border-[#5266eb] bg-[#5266eb] text-white hover:brightness-110', waiting && 'opacity-60 cursor-not-allowed')}>
            <LogIn strokeWidth={1.75} className="w-3.5 h-3.5" /> {connected ? 'Đăng nhập lại' : 'Đăng nhập Q-ERP'}
          </button>
        </div>
      </div>
    </div>
  );
}
