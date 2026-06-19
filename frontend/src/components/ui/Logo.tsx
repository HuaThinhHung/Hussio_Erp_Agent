'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Logo HUSSIO — ảnh /hussio-logo-clean.png (logo đầy đủ: chó + chữ HUSSIO, NỀN TRONG SUỐT,
 * đã cắt sát viền). Bản trong suốt này được "bake" 1 lần từ frontend/public/1.png.
 *   - mặc định (trên nền sáng: card login): logo navy như gốc.
 *   - dark=true (trên nền navy: sidebar): tô TRẮNG bằng filter (brightness-0 invert),
 *     KHÔNG cần ô nền trắng → nhìn liền mạch trên sidebar.
 * Nếu ảnh lỗi (404) → fallback chữ "H" theo brand (đảo màu theo nền).
 *
 * >>> Đổi logo: thay frontend/public/1.png rồi bake lại hussio-logo-clean.png <<<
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
          dark ? 'bg-white/10 text-[#ededf3]' : 'bg-[#5266eb] text-white',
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
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/hussio-logo-clean.png"
      alt="HUSSIO"
      style={{ width: size, height: size }}
      className={cn(
        'object-contain shrink-0 select-none',
        dark && 'brightness-0 invert', // navy → trắng để nổi trên nền navy
        className,
      )}
      onError={() => setErr(true)}
    />
  );
}
