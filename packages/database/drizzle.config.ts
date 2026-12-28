import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  // drizzle-kit이 .js로 적은 상대 경로를 읽을 수 있도록 빌드 결과를 쓴다.
  schema: './dist/schema/index.js',
  out: './migrations',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  },
});
