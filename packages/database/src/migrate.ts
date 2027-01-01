import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { grantAssessmentAccess } from './assessment-access.js';
import { createDatabase } from './client.js';

// 배포한 DB에 적용할 때 운영자가 직접 실행한다. 개발할 때는 npm run db:migrate를 쓴다. 같은 이력을 남긴다.

if (!process.env.DATABASE_URL) {
  throw new Error('마이그레이션 계정의 DATABASE_URL을 넣으세요.');
}
const db = createDatabase(process.env.DATABASE_URL, { max: 1 });
try {
  await migrate(db, {
    migrationsFolder: fileURLToPath(new URL('../migrations', import.meta.url)),
  });
  console.log('마이그레이션을 모두 적용했습니다.');
  if (process.env.API_DB_ROLE !== undefined) {
    await grantAssessmentAccess(db, process.env.API_DB_ROLE);
    console.log('API 계정에 기업 평가 권한을 부여했습니다.');
  }
} finally {
  await db.$client.end();
}
