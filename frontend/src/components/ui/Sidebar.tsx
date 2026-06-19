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
  TrendingUp,
  BrainCircuit,
} from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import Logo from './Logo';
import { getCurrentUser, getToken, clearAuth, AuthUser } from '@/lib/api';

const ROLE_LABEL: Record<string, string> = { admin: 'Quản trị viên', ceo: 'CEO · HUSSIO' };

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  serverOnline: boolean;
}

const NAV = [
  { id: 'dashboard', label: 'Tổng quan',       sub: 'Doanh thu & KPI',      icon: LayoutDashboard },
  { id: 'business',  label: 'Tổng quan KD',    sub: 'Realtime · ads · ROAS', icon: TrendingUp },
  { id: 'brain',     label: 'Bộ não AI',       sub: 'Chẩn đoán · bất thường', icon: BrainCircuit },
  { id: 'strategy',  label: 'Chiến lược AI',   sub: 'Nhập · xả · kênh · rủi ro', icon: Lightbulb },
  { id: 'analysis',  label: 'Phân tích hàng',  sub: 'Hot · chậm · sắp hết', icon: Boxes },
  { id: 'advisor',   label: 'Gợi ý nhập hàng', sub: 'Nên nhập · nên xả',    icon: ShoppingCart },
  { id: 'inventory', label: 'Tồn kho WMS',     sub: 'Tra cứu từng mã',      icon: Package },
];

const CHANNELS = [
  { id: 'facebook', label: 'Facebook', sub: 'Doanh thu · Ads · Tồn',  icon: Facebook    },
  { id: 'shopee',   label: 'Shopee',   sub: 'GMV · Traffic · CR',     icon: ShoppingBag },
  { id: 'tiktok',   label: 'TikTok',   sub: 'Tracking · Plan VSA',    icon: Music2     },
  { id: 'web',      label: 'Website',  sub: 'Mục tiêu theo tháng',    icon: Globe      },
];

export default function Sidebar({ activeTab, setActiveTab, serverOnline }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [user, setUser]       = useState<AuthUser | null>(null);
  const [hasAuth, setHasAuth] = useState(false);

  useEffect(() => { setUser(getCurrentUser()); setHasAuth(!!getToken()); }, []);
  const logout = () => { clearAuth(); window.location.reload(); };

  const displayName = user ? user.username.toUpperCase() : 'HUSSIO';
  const displayRole = user ? (ROLE_LABEL[user.role] || user.role) : 'Trung tâm điều hành';
  const initials    = (user?.username || 'HS').slice(0, 2).toUpperCase();

  return (
    <aside
      className={cn(
        'bg-[#171721] text-[#ededf3] border-r border-white/10 flex flex-col h-[100dvh] shrink-0 select-none',
        'transition-[width] duration-300 ease-in-out overflow-hidden',
        collapsed ? 'w-[60px]' : 'w-[224px]'
      )}
    >
      {/* ── Brand + Toggle ──────────────────────────────────── */}
      <div className={cn(
        'border-b border-white/10 relative',
        collapsed ? 'px-3 pt-4 pb-3 flex flex-col items-center gap-3' : 'px-5 pt-6 pb-5'
      )}>
        {/* Logo (+ tagline khi mở rộng) */}
        {collapsed ? (
          <Logo size={36} dark />
        ) : (
          <div className="min-w-0">
            <Logo size={84} dark />
            <p className="text-[11px] text-[#70707d] font-medium mt-2 whitespace-nowrap">ERP · WMS · AI Agent</p>
          </div>
        )}

        {/* Toggle button */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className={cn(
            'flex items-center justify-center rounded-md transition-colors w-7 h-7 text-[#70707d] hover:text-[#ededf3] hover:bg-white/5',
            !collapsed && 'absolute top-4 right-3'
          )}
          title={collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
          aria-label={collapsed ? 'Mở sidebar' : 'Thu gọn sidebar'}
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
          <p className="text-[11px] text-[#70707d] font-bold px-2 mb-3 whitespace-nowrap">Bảng điều khiển</p>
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
          <p className="text-[11px] text-[#70707d] font-bold px-2 mb-3 whitespace-nowrap">Kênh bán hàng</p>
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
              serverOnline ? 'bg-emerald-400' : 'bg-rose-400'
            )} />
          </div>
        )}

        {/* User */}
        {!collapsed ? (
          <div className="flex items-center gap-2.5 px-1">
            <div className="w-8 h-8 rounded-md bg-white/10 border border-white/15 flex items-center justify-center text-[12px] font-bold text-white shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-white leading-tight truncate">{displayName}</p>
              <p className="text-[11px] text-[#70707d] font-medium truncate mt-0.5">{displayRole}</p>
            </div>
          </div>
        ) : (
          <div className="flex justify-center" title={`${displayName} — ${displayRole}`}>
            <div className="w-8 h-8 rounded-md bg-white/10 border border-white/15 flex items-center justify-center text-[12px] font-bold text-white">
              {initials}
            </div>
          </div>
        )}

        {/* Logout */}
        {hasAuth && (
          collapsed ? (
            <button
              onClick={logout}
              title="Đăng xuất"
              className="w-full flex items-center justify-center py-1.5 rounded-md text-[#70707d] hover:text-[#ededf3] hover:bg-white/5 transition-colors"
            >
              <LogOut strokeWidth={1.75} className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={logout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] font-medium text-[#70707d] hover:text-[#ededf3] hover:bg-white/5 transition-colors"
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
          ? 'bg-[#5266eb] text-white shadow-sm hover:brightness-110'
          : 'text-[#c3c3cc] hover:text-[#ededf3] hover:bg-white/5'
      )}
    >
      <Icon
        strokeWidth={1.75}
        className={cn(
          'w-4 h-4 shrink-0',
          isActive ? 'text-white' : 'text-[#70707d] group-hover:text-[#ededf3]'
        )}
      />
      {!collapsed && (
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className={cn(
            'text-[13px] font-semibold leading-tight whitespace-nowrap',
            isActive ? 'text-white' : ''
          )}>
            {label}
          </div>
          <div className={cn(
            'text-[11px] leading-tight mt-0.5 font-medium whitespace-nowrap',
            isActive ? 'text-[#cdddff]' : 'text-[#70707d] group-hover:text-[#c3c3cc]'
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
      <span className="flex items-center gap-1.5 text-[#c3c3cc]">{icon} {label}</span>
      <span className="flex items-center gap-1">
        <span className={cn('w-1.5 h-1.5 rounded-full', online ? 'bg-emerald-400' : 'bg-rose-400')} />
        <span className={online ? 'text-emerald-400' : 'text-rose-400'}>{online ? 'Online' : 'Offline'}</span>
      </span>
    </div>
  );
}
