import type { Metadata } from 'next';
import '@fortawesome/fontawesome-svg-core/styles.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'HUSSIO ERP — AI Warehouse Agent',
  description: 'Hệ thống AI Agent quản lý kho hải ngoại Q-ERP: tồn kho, đơn xuất/nhập kho và thông báo Telegram cho thương hiệu HUSSIO.',
  keywords: 'HUSSIO, ERP, WMS, kho hàng, AI agent, Q-ERP, Glink, Telegram',
  icons: { icon: '/hussio-logo-clean.png', shortcut: '/hussio-logo-clean.png', apple: '/hussio-logo-clean.png' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className="scroll-smooth">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-[#171721] text-[#ededf3] min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
