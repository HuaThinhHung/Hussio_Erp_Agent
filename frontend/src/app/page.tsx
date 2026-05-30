'use client';

import { useState, useEffect, useRef } from 'react';
import Sidebar from '@/components/ui/Sidebar';
import ChatInput from '@/components/chat/ChatInput';
import ChatMessage from '@/components/chat/ChatMessage';
import DashboardTab from '@/components/dashboard/DashboardTab';
import AnalysisTab from '@/components/dashboard/AnalysisTab';
import AdvisorTab from '@/components/dashboard/AdvisorTab';
import InventoryTab from '@/components/dashboard/InventoryTab';
import OrdersTab from '@/components/dashboard/OrdersTab';
import InboundTab from '@/components/dashboard/InboundTab';
import { useChat } from '@/hooks/useChat';
import { checkHealth } from '@/lib/api';
import { StockItem } from '@/types';
import { cn } from '@/lib/utils';
import { MessageSquare, ArrowLeftRight } from 'lucide-react';

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [serverOnline, setServerOnline] = useState<boolean>(true);
  const [showChat, setShowChat] = useState<boolean>(true);

  // States for multitasking synchronization
  const [inventorySearch, setInventorySearch] = useState<string>('');
  const [ordersSearch, setOrdersSearch] = useState<string>('');
  const [lowStockCount, setLowStockCount] = useState<number>(0);
  const [pendingOrdersCount, setPendingOrdersCount] = useState<number>(0);

  // Chat integration using the custom hook
  const { messages, isLoading, sendUserMessage, clearChat, stopGeneration } = useChat();
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Ping backend /health — không cần bất kỳ credentials nào
  useEffect(() => {
    async function checkServer() {
      const ok = await checkHealth();
      setServerOnline(ok);
    }
    checkServer();
    const interval = setInterval(checkServer, 30 * 1000);
    return () => clearInterval(interval);
  }, []);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Handler for link click delegation inside the AI Chat responses
  const handleChatLinkClick = (type: 'product' | 'order' | 'asn', value: string) => {
    if (type === 'product') {
      setActiveTab('inventory');
      setInventorySearch(value);
    } else if (type === 'order') {
      setActiveTab('orders');
      setOrdersSearch(value);
    } else if (type === 'asn') {
      setActiveTab('inbound');
    }
  };

  // Helper to pass quick prompts from buttons on WMS tabs directly to chat
  const handleAskAI = (promptText: string) => {
    if (!showChat) setShowChat(true);
    sendUserMessage(promptText);
  };

  // Keep track of low stock alerts from WMS inventory tab
  const handleInventoryLoaded = (items: StockItem[]) => {
    const lowCount = items.filter(item => item.availableQty <= 15).length;
    setLowStockCount(lowCount);
  };

  // Keep track of wait-ship orders count from orders tab
  const handleOrdersLoaded = (count: number) => {
    setPendingOrdersCount(count);
  };

  return (
    <div className="flex h-screen bg-cream text-charcoal overflow-hidden font-sans">
      {/* Sidebar navigation */}
      <Sidebar
        activeTab={activeTab === 'dashboard' ? 'dashboard' : activeTab}
        setActiveTab={(tab) => {
          setActiveTab(tab === 'console' ? 'dashboard' : tab);
        }}
        serverOnline={serverOnline}
      />

      {/* Main Layout Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Side: Persistent & Collapsible AI Chat Column */}
        <div
          className={cn(
            'border-r border-line bg-white flex flex-col h-full transition-all duration-300 relative z-10 shrink-0',
            showChat ? 'w-[420px]' : 'w-0 overflow-hidden border-r-0'
          )}
        >
          {/* Chat Header */}
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-line bg-white">
            <div className="flex items-center gap-2.5">
              <span className="relative flex w-2.5 h-2.5">
                <span className="absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-60 animate-ping" />
                <span className="relative inline-flex rounded-full w-2.5 h-2.5 bg-green-500" />
              </span>
              <div>
                <h2 className="text-xs font-bold text-navy-800 font-display">Claude AI Assistant</h2>
                <p className="text-[12px] text-navy-600 font-medium">Trợ lý vận hành nội bộ HUSSIO</p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {isLoading && (
                <span className="text-[12px] text-navy-600 animate-pulse font-medium mr-1">
                  Đang xử lý...
                </span>
              )}
              <button
                onClick={clearChat}
                className="text-[12px] text-navy-600 hover:text-navy-800 border border-line hover:border-navy-300 px-2 py-1 rounded-md transition-colors"
                title="Xóa lịch sử chat"
              >
                Xóa chat
              </button>
            </div>
          </div>

          {/* Chat Messages Log */}
          <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4 bg-cream/40 scrollbar-thin">
            {messages.map((msg) => (
              <ChatMessage
                key={msg.id}
                message={msg}
                onLinkClick={handleChatLinkClick}
              />
            ))}
            <div ref={chatBottomRef} />
          </div>

          {/* Chat Inputs */}
          <ChatInput
            onSend={sendUserMessage}
            isLoading={isLoading}
            onStop={stopGeneration}
          />
        </div>

        {/* Dynamic Toggle Chat Button */}
        <button
          onClick={() => setShowChat(!showChat)}
          className="absolute left-0 top-1/2 -translate-y-1/2 z-30 w-5 h-12 bg-navy-800 hover:bg-navy-700 border border-y-navy-700 border-r-navy-700 rounded-r-lg flex items-center justify-center text-white transition-all shadow-md group cursor-pointer"
          title={showChat ? 'Ẩn trợ lý AI' : 'Mở trợ lý AI'}
          style={{ transform: showChat ? 'translateX(419px) translateY(-50%)' : 'translateX(0px) translateY(-50%)' }}
        >
          {showChat ? (
            <ArrowLeftRight strokeWidth={1.75} className="w-3.5 h-3.5" />
          ) : (
            <MessageSquare strokeWidth={1.75} className="w-3.5 h-3.5 text-white" />
          )}
        </button>

        {/* Right Side: Main Operational Workspace Container */}
        <main className="flex-1 flex flex-col h-full bg-cream overflow-hidden relative">
          {/* Tab Content Header Area */}
          <header className="flex items-center justify-between px-6 py-4 border-b border-line bg-white relative z-10">
            <div>
              <h2 className="text-lg font-bold font-display text-navy-800 tracking-tightish">
                {activeTab === 'dashboard' && 'Bảng Điều Hành Hợp Nhất'}
                {activeTab === 'analysis' && 'Phân Tích Hàng Hoá Kho Q-ERP'}
                {activeTab === 'advisor' && 'Gợi Ý Nhập Hàng Thông Minh'}
                {activeTab === 'inventory' && 'Quản Lý Kho Hàng Hải Ngoại'}
                {activeTab === 'orders' && 'Trung Tâm Đơn Hàng Outbound'}
                {activeTab === 'inbound' && 'Tiếp Nhận & Nhập Kho ASN'}
              </h2>
              <p className="text-[12px] text-navy-600 font-medium mt-0.5">
                {activeTab === 'dashboard' && 'Tổng quan tồn kho, đơn hàng & vận hành WMS Q-ERP'}
                {activeTab === 'analysis' && 'Hàng bán chạy · cần nhập gấp · vốn đọng · hàng mới — gợi ý nhập hàng'}
                {activeTab === 'advisor' && 'Nên nhập mã nào, bao nhiêu · nên xả mã nào — tính từ tốc độ bán'}
                {activeTab === 'inventory' && 'Kiểm soát số lượng tồn khả dụng, đóng băng, hư hỏng'}
                {activeTab === 'orders' && 'Theo dõi đơn hàng xuất, hãng vận chuyển và hủy đơn'}
                {activeTab === 'inbound' && 'Tiếp nhận xe hàng nhập kho nước ngoài'}
              </p>
            </div>

            {/* Quick tab indicator metrics */}
            <div className="flex gap-4 items-center">
              <div className="text-right hidden sm:block">
                <span className="text-[12px] text-navy-600 block font-semibold">Tồn kho cảnh báo</span>
                <span className={cn(
                  'text-xs font-bold',
                  lowStockCount > 0 ? 'text-amber-600' : 'text-green-600'
                )}>
                  {lowStockCount} SKU
                </span>
              </div>
              <div className="w-px h-6 bg-line hidden sm:block" />
              <div className="text-right hidden sm:block">
                <span className="text-[12px] text-navy-600 block font-semibold">Đơn chờ xuất</span>
                <span className={cn(
                  'text-xs font-bold',
                  pendingOrdersCount > 0 ? 'text-burgundy' : 'text-navy-600'
                )}>
                  {pendingOrdersCount} Đơn
                </span>
              </div>
            </div>
          </header>

          {/* Active Tab View Body */}
          <div className="flex-1 overflow-y-auto p-6 scrollbar-thin">
            {activeTab === 'dashboard' && (
              <DashboardTab
                onAskAI={handleAskAI}
                lowStockCount={lowStockCount}
                pendingOrdersCount={pendingOrdersCount}
                onSwitchTab={setActiveTab}
              />
            )}
            {activeTab === 'analysis' && (
              <AnalysisTab onAskAI={handleAskAI} />
            )}
            {activeTab === 'advisor' && (
              <AdvisorTab onAskAI={handleAskAI} />
            )}
            {activeTab === 'inventory' && (
              <InventoryTab
                onAskAI={handleAskAI}
                onInventoryLoaded={handleInventoryLoaded}
                searchFilter={inventorySearch}
                setSearchFilter={setInventorySearch}
              />
            )}
            {activeTab === 'orders' && (
              <OrdersTab
                onAskAI={handleAskAI}
                onOrdersLoaded={handleOrdersLoaded}
              />
            )}
            {activeTab === 'inbound' && (
              <InboundTab
                onAskAI={handleAskAI}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
