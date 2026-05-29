'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function DashboardPage() {
  const router = useRouter();

  useEffect(() => {
    // Redirect to root which has the Unified Console (including persistent WMS Dashboard)
    router.replace('/');
  }, [router]);

  return (
    <div className="flex h-screen items-center justify-center bg-dark-950 text-white font-sans">
      <div className="text-center space-y-3">
        <div className="w-10 h-10 bg-hussio-gold rounded-xl flex items-center justify-center mx-auto animate-spin">
          <span className="text-black font-bold font-display text-lg">H</span>
        </div>
        <p className="text-xs text-dark-400 font-medium">Đang chuyển hướng đến Bàn Điều Khiển Hợp Nhất HUSSIO...</p>
      </div>
    </div>
  );
}
