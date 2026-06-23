'use client';

import { useState, useEffect, useMemo } from 'react';
import { RefreshCw, FileSpreadsheet, LayoutDashboard, AlertTriangle } from '@/components/ui/icons';
import { listChannelTabsApi, fetchChannelTabApi, ChannelName, SheetTab } from '@/lib/api';
import { cn } from '@/lib/utils';
import WebDashboard from './WebDashboard';
import ShopeeDashboard from './ShopeeDashboard';
import TikTokDashboard from './TikTokDashboard';
import FacebookDashboard from './FacebookDashboard';

interface Props {
  channel: ChannelName;
  channelLabel: string;
}

const NUM_REGEX = /^-?[\d.,]+(\s?[%đ₫])?$|^-?[\d.,]+\s?(đ|VND|₫)?$/i;
const isNumberCell = (s: string): boolean => {
  const t = s.trim();
  return !!t && NUM_REGEX.test(t) && /\d/.test(t);
};

// Channel có dashboard riêng (parser hỗ trợ).
const HAS_DASHBOARD: Partial<Record<ChannelName, true>> = { web: true, shopee: true, tiktok: true, facebook: true };

export default function ChannelReportTab({ channel, channelLabel }: Props) {
  const [mode, setMode] = useState<'dashboard' | 'sheet'>(
    HAS_DASHBOARD[channel] ? 'dashboard' : 'sheet',
  );

  // Reset mode khi đổi kênh
  useEffect(() => {
    setMode(HAS_DASHBOARD[channel] ? 'dashboard' : 'sheet');
  }, [channel]);

  if (mode === 'dashboard' && channel === 'web') {
    return <WebDashboard onViewRaw={() => setMode('sheet')} />;
  }
  if (mode === 'dashboard' && channel === 'shopee') {
    return <ShopeeDashboard onViewRaw={() => setMode('sheet')} />;
  }
  if (mode === 'dashboard' && channel === 'tiktok') {
    return <TikTokDashboard onViewRaw={() => setMode('sheet')} />;
  }
  if (mode === 'dashboard' && channel === 'facebook') {
    return <FacebookDashboard onViewRaw={() => setMode('sheet')} />;
  }

  return (
    <RawSheetView
      channel={channel}
      channelLabel={channelLabel}
      onBackToDashboard={HAS_DASHBOARD[channel] ? () => setMode('dashboard') : undefined}
    />
  );
}

interface RawProps {
  channel: ChannelName;
  channelLabel: string;
  onBackToDashboard?: () => void;
}

function RawSheetView({ channel, channelLabel, onBackToDashboard }: RawProps) {
  const [tabs, setTabs]           = useState<SheetTab[]>([]);
  const [activeGid, setActiveGid] = useState<string | null>(null);
  const [rows, setRows]           = useState<string[][]>([]);
  const [loadingTabs, setLoadingTabs] = useState(true);
  const [loadingRows, setLoadingRows] = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const [lastFetch, setLastFetch] = useState<Date | null>(null);

  useEffect(() => {
    setLoadingTabs(true); setError(null); setRows([]); setActiveGid(null);
    listChannelTabsApi(channel).then((res) => {
      if (res?.success && res.data?.tabs?.length) {
        setTabs(res.data.tabs);
        setActiveGid(res.data.tabs[0].gid);
      } else {
        setTabs([]);
        setError('Không tải được danh sách sheet — kiểm tra file đã share công khai chưa.');
      }
      setLoadingTabs(false);
    });
  }, [channel]);

  useEffect(() => {
    if (!activeGid) return;
    let ignore = false;            // chống race: bỏ kết quả nếu đã đổi tab/kênh trước khi response về
    setLoadingRows(true); setError(null);
    fetchChannelTabApi(channel, activeGid).then((res) => {
      if (ignore) return;          // response của gid/kênh cũ → không ghi đè dữ liệu đang hiển thị
      if (res?.success && res.data?.rows) {
        setRows(res.data.rows);
        setLastFetch(new Date());
      } else { setRows([]); setError('Không tải được dữ liệu sheet.'); }
      setLoadingRows(false);
    });
    return () => { ignore = true; };
  }, [channel, activeGid]);

  const refresh = () => {
    if (!activeGid) return;
    setLoadingRows(true); setError(null);
    fetchChannelTabApi(channel, activeGid).then((res) => {
      if (res?.success && res.data?.rows) { setRows(res.data.rows); setLastFetch(new Date()); }
      else { setRows([]); setError('Không tải được dữ liệu sheet.'); }
      setLoadingRows(false);
    });
  };

  const activeTabName = tabs.find((t) => t.gid === activeGid)?.name || '';

  const cleanRows = useMemo(() => {
    if (rows.length === 0) return [];
    const maxLen = Math.max(...rows.map((r) => r.length));
    let lastUsefulCol = -1;
    for (let c = 0; c < maxLen; c++) {
      if (rows.some((r) => (r[c] ?? '').trim() !== '')) lastUsefulCol = c;
    }
    if (lastUsefulCol < 0) return [];
    return rows
      .map((r) => r.slice(0, lastUsefulCol + 1))
      .filter((r) => r.some((c) => (c ?? '').trim() !== ''));
  }, [rows]);

  return (
    <div className="flex flex-col md:flex-row gap-3 md:gap-4 h-auto md:h-[calc(100dvh-180px)]">
      <aside className="w-full md:w-60 shrink-0 max-h-44 md:max-h-none bg-white border border-line rounded-md overflow-hidden flex flex-col">
        <div className="px-3 py-2.5 border-b border-line bg-navy-800 text-white flex items-center gap-2">
          <FileSpreadsheet strokeWidth={1.75} className="w-3.5 h-3.5" />
          <span className="text-[11px] font-bold uppercase tracking-wide">{channelLabel}</span>
          <span className="ml-auto text-[10px] text-navy-200">{tabs.length} sheet</span>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin py-1">
          {loadingTabs ? (
            <div className="px-3 py-4 text-[12px] text-navy-500">Đang tải danh sách...</div>
          ) : tabs.length === 0 ? (
            <div className="px-3 py-4 text-[12px] text-rose-600">Không có sheet nào.</div>
          ) : (
            tabs.map((t) => (
              <button
                key={t.gid}
                onClick={() => setActiveGid(t.gid)}
                className={cn(
                  'w-full text-left px-3 py-2 text-[12px] leading-tight transition-colors border-l-2',
                  activeGid === t.gid
                    ? 'bg-cream border-navy-800 text-navy-800 font-semibold'
                    : 'border-transparent text-charcoal hover:bg-cream/60',
                )}
              >
                {t.name}
              </button>
            ))
          )}
        </div>
      </aside>

      <div className="flex-1 bg-white border border-line rounded-md flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-line bg-cream/40">
          <div className="min-w-0">
            <p className="text-[11px] text-navy-500 font-medium uppercase tracking-wide">Sheet đang xem</p>
            <p className="text-sm font-bold text-navy-800 truncate">{activeTabName || '—'}</p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {lastFetch && (
              <span className="text-[11px] text-navy-500 hidden sm:inline">
                Cập nhật: {lastFetch.toLocaleTimeString('vi-VN')}
              </span>
            )}
            <button onClick={refresh} disabled={loadingRows || !activeGid}
              className="flex items-center gap-1.5 text-[12px] font-medium text-navy-700 hover:text-navy-800 border border-line hover:border-navy-300 px-2.5 py-1.5 rounded-md transition-colors disabled:opacity-50">
              <RefreshCw strokeWidth={1.75} className={cn('w-3.5 h-3.5', loadingRows && 'animate-spin')} />
              Tải lại
            </button>
            {onBackToDashboard && (
              <button onClick={onBackToDashboard}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-white bg-navy-800 hover:bg-navy-700 px-2.5 py-1.5 rounded-md transition-colors">
                <LayoutDashboard strokeWidth={1.75} className="w-3.5 h-3.5" />
                Quay về Dashboard
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-auto scrollbar-thin">
          {loadingRows ? (
            <div className="p-4 space-y-2">
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-6 rounded" />)}
            </div>
          ) : error ? (
            <div className="p-8 text-center">
              <AlertTriangle strokeWidth={1.5} className="w-10 h-10 text-navy-300 mx-auto mb-3" />
              <p className="text-sm text-rose-600 font-display font-bold">Không tải được dữ liệu</p>
              <p className="text-[13px] text-navy-600 mt-1.5 leading-relaxed">{error}</p>
              <button onClick={refresh} disabled={loadingRows || !activeGid}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-navy-700 border border-line hover:border-navy-300 px-3 py-1.5 rounded-md transition-colors disabled:opacity-50">
                <RefreshCw strokeWidth={1.75} className="w-3.5 h-3.5" /> Tải lại
              </button>
            </div>
          ) : cleanRows.length === 0 ? (
            <div className="p-8 text-center">
              <FileSpreadsheet strokeWidth={1.5} className="w-10 h-10 text-navy-300 mx-auto mb-3" />
              <p className="text-sm text-navy-700 font-display font-bold">Sheet rỗng</p>
              <p className="text-[13px] text-navy-600 mt-1.5">Sheet này chưa có dữ liệu để hiển thị.</p>
            </div>
          ) : (
            <CsvGridTable rows={cleanRows} />
          )}
        </div>
      </div>
    </div>
  );
}

function CsvGridTable({ rows }: { rows: string[][] }) {
  const [header, ...body] = rows;
  return (
    <table className="text-[12px] border-collapse w-full">
      <thead className="sticky top-0 bg-navy-800 text-white z-10">
        <tr>
          {header.map((h, i) => (
            <th key={i} className="px-2 py-1.5 text-left font-semibold border-r border-navy-700 whitespace-nowrap" title={h}>
              <div className="max-w-[180px] truncate">{h || ' '}</div>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {body.map((row, ri) => (
          <tr key={ri} className={ri % 2 === 0 ? 'bg-white' : 'bg-cream/30'}>
            {row.map((cell, ci) => {
              const isNum = isNumberCell(cell);
              return (
                <td key={ci}
                    className={cn('px-2 py-1 border-r border-b border-line whitespace-nowrap', isNum && 'text-right font-mono tabular-nums')}
                    title={cell}>
                  <div className="max-w-[200px] truncate">{cell || ' '}</div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
