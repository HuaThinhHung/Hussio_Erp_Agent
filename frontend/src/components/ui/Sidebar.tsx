'use client';

import { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Package,
  Boxes,
  ShoppingCart,
  Activity,
  Send,
  LogOut,
  Facebook,
  ShoppingBag,
  Music2,
  Globe,
  PanelLeftClose,
  PanelLeftOpen,
  Lightbulb,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getAccessCode, clearAccessCode } from '@/lib/api';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  serverOnline: boolean;
}

const NAV = [
  { id: 'dashboard', label: 'Tổng Quan',       sub: 'Doanh thu & KPI',      icon: LayoutDashboard },
  { id: 'strategy',  label: 'Chiến Lược AI',   sub: 'Nhập · xả · kênh · rủi ro', icon: Lightbulb },
  { id: 'analysis',  label: 'Phân Tích Hàng',  sub: 'Hot · chậm · sắp hết', icon: Boxes },
  { id: 'advisor',   label: 'Gợi Ý Nhập Hàng', sub: 'Nên nhập · nên xả',    icon: ShoppingCart },
  { id: 'inventory', label: 'Tồn Kho WMS',     sub: 'Tra cứu từng mã',      icon: Package },
];

const CHANNELS = [
  { id: 'facebook', label: 'Facebook', sub: 'Doanh thu · Ads · Tồn',  icon: Facebook    },
  { id: 'shopee',   label: 'Shopee',   sub: 'GMV · Traffic · CR',     icon: ShoppingBag },
  { id: 'tiktok',   label: 'TikTok',   sub: 'Tracking · Plan VSA',    icon: Music2     },
  { id: 'web',      label: 'Website',  sub: 'Mục tiêu theo tháng',    icon: Globe      },
];

export default function Sidebar({ activeTab, setActiveTab, serverOnline }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [hasCode, setHasCode] = useState(false);

  useEffect(() => { setHasCode(!!getAccessCode()); }, []);
  const logout = () => { clearAccessCode(); window.location.reload(); };

  return (
    <aside
      className={cn(
        'bg-navy-800 text-navy-100 flex flex-col h-screen shrink-0 select-none',
        'transition-[width] duration-300 ease-in-out overflow-hidden',
        collapsed ? 'w-[60px]' : 'w-[224px]'
      )}
    >
      {/* ── Brand + Toggle ──────────────────────────────────── */}
      <div className={cn(
        'border-b border-white/10 flex items-center',
        collapsed ? 'px-3 pt-4 pb-3 flex-col gap-3' : 'px-5 pt-5 pb-4 gap-3 justify-between'
      )}>
        {/* Logo */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-md bg-white flex items-center justify-center shrink-0">
            <span className="text-navy-800 font-bold font-display text-lg leading-none">H</span>
          </div>
          <div
            className={cn(
              'transition-all duration-300 overflow-hidden whitespace-nowrap',
              collapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'
            )}
          >
            <h1 className="text-[13px] font-bold text-white font-display leading-tight">HUSSIO</h1>
            <p className="text-[11px] text-navy-300 font-medium mt-0.5">ERP · WMS · AI Agent</p>
          </div>
        </div>

        {/* Toggle button */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            'shrink-0 flex items-center justify-center rounded-md transition-colors',
            'w-7 h-7 text-navy-300 hover:text-white hover:bg-white/10',
            collapsed && 'mt-1'
          )}
          title={collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
        >
          {collapsed
            ? <PanelLeftOpen  strokeWidth={1.75} className="w-4 h-4" />
            : <PanelLeftClose strokeWidth={1.75} className="w-4 h-4" />
          }
        </button>
      </div>

      {/* ── Navigation ─────────────────────────────────────── */}
      <nav className="flex-1 px-2 py-4 space-y-1 overflow-y-auto scrollbar-hide">

        {!collapsed && (
          <p className="text-[11px] text-navy-400 font-bold px-2 mb-3 whitespace-nowrap">Bảng điều khiển</p>
        )}
        {collapsed && <div className="h-3" />}

        {NAV.map(({ id, label, sub, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <NavItem
              key={id}
              id={id}
              label={label}
              sub={sub}
              icon={Icon}
              isActive={isActive}
              collapsed={collapsed}
              onClick={() => setActiveTab(id)}
            />
          );
        })}

        <div className="my-3 h-px bg-white/10" />

        {!collapsed && (
          <p className="text-[11px] text-navy-400 font-bold px-2 mb-3 whitespace-nowrap">Kênh bán hàng</p>
        )}

        {CHANNELS.map(({ id, label, sub, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <NavItem
              key={id}
              id={id}
              label={label}
              sub={sub}
              icon={Icon}
              isActive={isActive}
              collapsed={collapsed}
              onClick={() => setActiveTab(id)}
            />
          );
        })}

        {/* Quick access — ẩn khi thu gọn */}
        {!collapsed && (
          <>
            <div className="my-3 h-px bg-white/10" />
            <p className="text-[11px] text-navy-400 font-bold px-2 mb-2">Truy cập nhanh</p>
            {[
              { label: 'Tổng quan doanh thu', tab: 'dashboard', dot: 'bg-powder' },
              { label: 'Hàng sắp hết',        tab: 'inventory', dot: 'bg-amber-400' },
              { label: 'Gợi ý nhập hàng',     tab: 'advisor',   dot: 'bg-emerald-400' },
            ].map((item) => (
              <button
                key={item.tab}
                onClick={() => setActiveTab(item.tab)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left hover:bg-white/10 transition-all duration-150 group"
              >
                <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', item.dot)} />
                <span className="text-[12px] font-medium text-navy-300 group-hover:text-white transition-colors leading-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            ))}
          </>
        )}
      </nav>

      {/* ── Footer ─────────────────────────────────────────── */}
      <div className={cn(
        'pb-4 pt-3 border-t border-white/10',
        collapsed ? 'px-2 space-y-2' : 'px-3 space-y-3'
      )}>
        {/* Status */}
        {!collapsed ? (
          <div className="bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 space-y-2">
            <StatusRow icon={<Activity strokeWidth={1.75} className="w-3 h-3" />} label="Backend API"  online={serverOnline} />
            <StatusRow icon={<Send strokeWidth={1.75} className="w-3 h-3" />}     label="Telegram Bot" online={serverOnline} />
          </div>
        ) : (
          <div
            title={serverOnline ? 'Backend · Telegram: Online' : 'Backend · Telegram: Offline'}
            className="flex justify-center py-1"
          >
            <span className={cn(
              'w-2 h-2 rounded-full',
              serverOnline ? 'bg-green-400' : 'bg-red-400'
            )} />
          </div>
        )}

        {/* User */}
        {!collapsed ? (
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-8 h-8 rounded-md bg-white/10 border border-white/15 flex items-center justify-center text-[12px] font-bold text-white shrink-0">
              HH
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-white leading-tight truncate">Hứa Thịnh Hưng</p>
              <p className="text-[11px] text-navy-300 font-medium truncate mt-0.5">IT Executive · HUSSIO</p>
            </div>
          </div>
        ) : (
          <div className="flex justify-center" title="Hứa Thịnh Hưng — IT Executive">
            <div className="w-8 h-8 rounded-md bg-white/10 border border-white/15 flex items-center justify-center text-[12px] font-bold text-white">
              HH
            </div>
          </div>
        )}

        {/* Logout */}
        {hasCode && (
          collapsed ? (
            <button
              onClick={logout}
              title="Đăng xuất"
              className="w-full flex items-center justify-center py-1.5 rounded-md text-navy-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <LogOut strokeWidth={1.75} className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={logout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] font-medium text-navy-300 hover:text-white hover:bg-white/10 transition-colors"
            >
              <LogOut strokeWidth={1.75} className="w-3.5 h-3.5" /> Đăng xuất
            </button>
          )
        )}
      </div>
    </aside>
  );
}

/* ── NavItem component ─────────────────────────────────── */
interface NavItemProps {
  id: string;
  label: string;
  sub: string;
  icon: React.ElementType;
  isActive: boolean;
  collapsed: boolean;
  onClick: () => void;
}

function NavItem({ label, sub, icon: Icon, isActive, collapsed, onClick }: NavItemProps) {
  return (
    <button
      onClick={onClick}
      title={collapsed ? `${label} — ${sub}` : undefined}
      className={cn(
        'w-full flex items-center gap-3 rounded-md text-left transition-all duration-200 group',
        collapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5',
        isActive
          ? 'bg-white text-navy-800 shadow-sm'
          : 'text-navy-200 hover:text-white hover:bg-white/10'
      )}
    >
      <Icon
        strokeWidth={1.75}
        className={cn(
          'w-4 h-4 shrink-0',
          isActive ? 'text-navy-800' : 'text-navy-300 group-hover:text-white'
        )}
      />
      {!collapsed && (
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className={cn(
            'text-[13px] font-semibold leading-tight whitespace-nowrap',
            isActive ? 'text-navy-800' : ''
          )}>
            {label}
          </div>
          <div className={cn(
            'text-[11px] leading-tight mt-0.5 font-medium whitespace-nowrap',
            isActive ? 'text-navy-500' : 'text-navy-400 group-hover:text-navy-200'
          )}>
            {sub}
          </div>
        </div>
      )}
    </button>
  );
}

/* ── StatusRow ─────────────────────────────────────────── */
function StatusRow({ icon, label, online }: { icon: React.ReactNode; label: string; online: boolean }) {
  return (
    <div className="flex items-center justify-between text-[11px]">
      <span className="flex items-center gap-1.5 text-navy-300">{icon} {label}</span>
      <span className="flex items-center gap-1">
        <span className={cn('w-1.5 h-1.5 rounded-full', online ? 'bg-green-400' : 'bg-red-400')} />
        <span className={online ? 'text-green-300' : 'text-red-300'}>{online ? 'Online' : 'Offline'}</span>
      </span>
    </div>
  );
}
