/** @type {import('next').NextConfig} */
// Proxy mọi /api và /health về backend (port 3001) NGAY TRÊN MÁY CHỦ.
// → Frontend gọi same-origin (/api/...) nên chỉ cần MỘT địa chỉ là chạy đủ:
//   localhost, LAN (192.168.x), tunnel (trycloudflare), hay tên miền q-erp.hussio-vn.com.
const BACKEND = process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:3001';

const nextConfig = {
  reactStrictMode: true,
  // Tách thư mục build theo chế độ: `next dev` (development) ghi vào `.next-dev`,
  // còn `next build`/`next start` (production) giữ `.next`. → chạy dev SONG SONG với
  // production trên cùng máy mà KHÔNG ghi đè lẫn nhau (tránh lỗi 404 asset đã gặp).
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  // Cho phép truy cập dev server qua các tên miền/IP ngoài localhost (tunnel, LAN)
  // → tắt cảnh báo "Cross origin request detected ... /_next/*" khi serve qua erp.hussio-vn.com.
  allowedDevOrigins: ['erp.hussio-vn.com', '*.hussio-vn.com', '*.trycloudflare.com'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${BACKEND}/api/:path*` },
      { source: '/health',     destination: `${BACKEND}/health` },
    ];
  },
};

export default nextConfig;
