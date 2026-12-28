import { sql } from 'drizzle-orm';
import { expect, test } from 'vitest';
import { createDatabase } from './client.js';

test('PostgreSQL에 연결한다', async () => {
  const db = createDatabase(
    process.env.DATABASE_URL ??
      'postgres://postgres:postgres@127.0.0.1:5433/project_c',
  );
  try {
    const result = await db.execute(sql`select 1 as value`);
    expect(result.rows).toEqual([{ value: 1 }]);
  } finally {
    await db.$client.end();
  }
});
