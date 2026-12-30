import { drizzle } from 'drizzle-orm/node-postgres';
import type { PoolConfig } from 'pg';
import * as schema from './schema/index.js';

/** 끝낼 때 `db.$client.end()`로 연결을 닫는다. */
export function createDatabase(
  connectionString: string,
  options: Pick<
    PoolConfig,
    'max' | 'connectionTimeoutMillis' | 'query_timeout'
  > = {},
) {
  return drizzle({ connection: { ...options, connectionString }, schema });
}
export type Database = ReturnType<typeof createDatabase>;
