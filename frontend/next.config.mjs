/** @type {import('next').NextConfig} */
// Proxy mọi /api và /health về backend (port 3001) NGAY TRÊN MÁY CHỦ.
// → Frontend gọi same-origin (/api/...) nên chỉ cần MỘT địa chỉ là chạy đủ:
//   localhost, LAN (192.168.x), tunnel (trycloudflare), hay tên miền q-erp.hussio-vn.com.
const BACKEND = process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:3001';

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${BACKEND}/api/:path*` },
      { source: '/health',     destination: `${BACKEND}/health` },
    ];
  },
};

export default nextConfig;
