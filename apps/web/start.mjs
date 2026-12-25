import { cpSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Next.js의 standalone 서버에는 정적 파일과 public 폴더가 자동으로 복사되지 않는다.
const web = import.meta.dirname;
const output = join(web, '.next/standalone/apps/web');
if (!existsSync(join(output, 'server.js'))) {
  throw new Error('먼저 저장소 루트에서 npm run build를 실행하세요.');
}
for (const path of ['.next/static', 'public']) {
  const source = join(web, path);
  if (existsSync(source)) cpSync(source, join(output, path), { recursive: true });
}

process.env.HOSTNAME ??= '127.0.0.1';
await import('./.next/standalone/apps/web/server.js');
