import path from 'node:path';
import type { NextConfig } from 'next';

const root = path.join(import.meta.dirname, '../..');

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    '/solution/review': [
      './.local/prototype-a/work.html',
      './src/components/solver/replay/review.js',
      './src/components/solver/replay/review.css',
    ],
    '/problems/*/review': [
      './.local/prototype-a/work.html',
      './src/components/solver/replay/review.js',
      './src/components/solver/replay/review.css',
    ],
  },
  turbopack: {
    root,
    rules: { '*.css': { loaders: ['@tailwindcss/turbopack'] } },
  },
  // 휴대폰은 HTTPS에서만 카메라를 연다. 개발할 때 cloudflared의 임시 주소로 열 수 있게 한다.
  allowedDevOrigins: ['*.trycloudflare.com'],
  // 브라우저가 화면과 같은 주소로 API를 부를 수 있도록 /api를 API 서버로 보낸다.
  async rewrites() {
    const api = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';
    return {
      beforeFiles: [
        {
          source: '/problems/:problemId/review',
          has: [{ type: 'query', key: 'attempt' }],
          missing: [
            { type: 'query', key: 'trial' },
            { type: 'query', key: 'case' },
          ],
          destination: '/problems/:problemId/review/ade',
        },
      ],
      afterFiles: [
        { source: '/api/:path*', destination: `${api}/api/:path*` },
        {
          source: '/ws/v1/attempts/:id',
          destination: `${api}/ws/v1/attempts/:id`,
        },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
