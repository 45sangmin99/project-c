import path from 'node:path';
import type { NextConfig } from 'next';

const root = path.join(import.meta.dirname, '../..');

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: root,
  turbopack: {
    root,
    rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } },
  },
  // 브라우저가 화면과 같은 주소로 API를 부를 수 있도록 /api를 API 서버로 보낸다.
  async rewrites() {
    const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
    return [{ source: '/api/:path*', destination: `${api}/api/:path*` }];
  },
};

export default nextConfig;
