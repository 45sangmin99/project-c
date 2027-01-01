import { randomUUID } from 'node:crypto';
import { createDatabase, type Database } from '@project-c/database';
import { sql } from 'drizzle-orm';

const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@127.0.0.1:5433/project_c';

export interface SeparateTables {
  readonly db: Database;
  /** db의 연결을 끊은 다음에 불러도 된다. */
  readonly drop: () => Promise<void>;
}

/**
 * 빈 테이블을 따로 만든다. 같은 DB를 쓰는 API 서버가 켜져 있어도 그 서버의 대기열과 정리 작업이 테스트의 행을 가져가지 않고,
 * 테스트도 개발하며 쌓은 기록을 폐기하지 않는다. 외래 키는 복사하지 않는다.
 */
export async function createSeparateTables(): Promise<SeparateTables> {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const schema = sql.identifier(name);
  const url = new URL(DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${name}`);
  const db = createDatabase(url.href);
  await db.execute(sql`create schema ${schema}`);
  const { rows } = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  for (const { tablename } of rows) {
    const table = sql.identifier(tablename);
    await db.execute(
      sql`create table ${table} (like public.${table} including all)`,
    );
  }
  return {
    db,
    drop: async () => {
      const cleaner = createDatabase(DATABASE_URL);
      await cleaner.execute(sql`drop schema ${schema} cascade`);
      await cleaner.$client.end();
    },
  };
}
