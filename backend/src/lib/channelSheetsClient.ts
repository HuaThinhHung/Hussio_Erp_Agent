/**
 * ============================================================
 * Channel Sheets Client — Đọc 4 file Google Sheet kênh con (read-only)
 * ============================================================
 * 4 file:  Facebook · Shopee · TikTok · Web
 *
 * - listChannelTabs(channel): liệt kê tab của 1 file (parse từ htmlview)
 * - fetchChannelTabRows(channel, gid): lấy 1 tab dạng CSV grid
 *
 * Cache in-memory 5 phút mỗi loại — tránh đập vào Google liên tục
 * khi nhiều client cùng mở dashboard.
 * ============================================================
 */
import axios from 'axios';
import { parseCsv } from './sheetClient';
import { logger } from './logger';

export type ChannelName = 'facebook' | 'shopee' | 'tiktok' | 'web';

export const CHANNEL_SHEET_IDS: Record<ChannelName, string> = {
  facebook: '1e-974qmSDm6UiC5rVzdTO62S4Juvzsab',
  shopee:   '1Ip6DKIluu8m88pVCYqAfv34LmFXPqC5DSxNWBJQATB8',
  tiktok:   '1zDCt2_6P9XZgGZ_btiO552Iiyf0yUqIgjjBKPBsKQPQ',
  web:      '1q3ES1Jbq_-nXZVTgiM7KLSoeTq4WR_b5fvw8tXuwUVw',
};

export const CHANNEL_LABELS: Record<ChannelName, string> = {
  facebook: 'Facebook',
  shopee:   'Shopee',
  tiktok:   'TikTok',
  web:      'Website',
};

export interface SheetTab { name: string; gid: string }

export function isChannel(n: string): n is ChannelName {
  return n === 'facebook' || n === 'shopee' || n === 'tiktok' || n === 'web';
}

const TTL_MS = 5 * 60 * 1000;
const tabsCache = new Map<string, { at: number; tabs: SheetTab[] }>();
const csvCache  = new Map<string, { at: number; rows: string[][] }>();

/** Liệt kê tab của 1 file kênh — parse từ htmlview (file phải public link view). */
export async function listChannelTabs(channel: ChannelName): Promise<SheetTab[]> {
  const id = CHANNEL_SHEET_IDS[channel];
  const hit = tabsCache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.tabs;

  const url = `https://docs.google.com/spreadsheets/d/${id}/htmlview`;
  const res = await axios.get<string>(url, { timeout: 20000, responseType: 'text' });
  if (typeof res.data === 'string' && res.data.includes('ServiceLogin')) {
    throw new Error(`Sheet kênh "${channel}" chưa ở chế độ "Bất kỳ ai có link → Người xem".`);
  }

  const tabs: SheetTab[] = [];
  const re = /items\.push\(\{name: "([^"]+)"[^}]*?gid: "(\d+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(res.data)) !== null) {
    tabs.push({ name: m[1].replace(/\\\//g, '/').replace(/\\"/g, '"'), gid: m[2] });
  }
  if (tabs.length === 0) {
    logger.warn(`[ChannelSheets] Không tìm thấy tab nào trong file ${channel}`);
  }
  tabsCache.set(id, { at: Date.now(), tabs });
  return tabs;
}

/** Lấy 1 tab cụ thể dạng grid CSV (cache 5 phút). */
export async function fetchChannelTabRows(channel: ChannelName, gid: string): Promise<string[][]> {
  const id  = CHANNEL_SHEET_IDS[channel];
  const key = `${id}:${gid}`;
  const hit = csvCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rows;

  const url = `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&gid=${gid}&_cb=${Date.now()}`;
  const res = await axios.get<string>(url, {
    timeout: 30000,
    responseType: 'text',
    headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' },
  });
  if (typeof res.data === 'string' && res.data.trimStart().startsWith('<')) {
    throw new Error(`Sheet kênh "${channel}" chưa public link-view (Google trả HTML, không phải CSV).`);
  }
  const rows = parseCsv(res.data);
  csvCache.set(key, { at: Date.now(), rows });
  return rows;
}

/** Xoá cache (gọi khi muốn ép refetch ngay) */
export function clearChannelCache(): void {
  tabsCache.clear();
  csvCache.clear();
}
