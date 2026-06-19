'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Logo HUSSIO — hiển thị ảnh /hussio-logo.png trong khung bo góc.
 * Nếu CHƯA có file (404) → fallback chữ "H" theo brand, tự đảo màu theo nền:
 *   - mặc định (trên nền sáng: card login, header): hộp navy + chữ H trắng.
 *   - dark=true (trên nền navy: sidebar): hộp trắng + chữ H navy.
 *
 * >>> Để hiện logo thật: lưu ảnh vào  frontend/public/hussio-logo.png  <<<
 */
export default function Logo({
  size = 36,
  dark = false,
  className,
}: {
  size?: number;
  dark?: boolean;
  className?: string;
}) {
  const [err, setErr] = useState(false);

  if (err) {
    return (
      <div
        className={cn(
          'rounded-md flex items-center justify-center shrink-0 font-bold font-display leading-none select-none',
          dark ? 'bg-white text-navy-800' : 'bg-navy-800 text-white',
          className,
        )}
        style={{ width: size, height: size, fontSize: size * 0.5 }}
        aria-label="HUSSIO"
      >
        H
      </div>
    );
  }

  return (
    <div
      className={cn(
        'rounded-md bg-white flex items-center justify-center shrink-0 overflow-hidden border border-line/60',
        className,
      )}
      style={{ width: size, height: size }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/hussio-logo.png"
        alt="HUSSIO"
        className="w-full h-full object-contain p-0.5"
        onError={() => setErr(true)}
      />
    </div>
  );
}
