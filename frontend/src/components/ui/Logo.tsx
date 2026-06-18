'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Logo HUSSIO — hiển thị ảnh /hussio-logo.png trong khung trắng bo góc.
 * Nếu CHƯA có file (404) → tự fallback chữ "H" để không vỡ giao diện.
 *
 * >>> Để hiện logo: lưu ảnh chó HUSSIO vào  frontend/public/hussio-logo.png  <<<
 */
export default function Logo({ size = 36, className }: { size?: number; className?: string }) {
  const [err, setErr] = useState(false);
  return (
    <div
      className={cn('rounded-md bg-white flex items-center justify-center shrink-0 overflow-hidden border border-line/60', className)}
      style={{ width: size, height: size }}
    >
      {err ? (
        <span className="text-navy-800 font-bold font-display leading-none" style={{ fontSize: size * 0.5 }}>H</span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/hussio-logo.png"
          alt="HUSSIO"
          className="w-full h-full object-contain p-0.5"
          onError={() => setErr(true)}
        />
      )}
    </div>
  );
}
