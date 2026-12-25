import { drizzle } from 'drizzle-orm/node-postgres';
import * as schema from './schema/index.js';

/** 끝낼 때 `db.$client.end()`로 연결을 닫는다. */
export function createDatabase(connectionString: string) {
  return drizzle(connectionString, { schema });
}
export type Database = ReturnType<typeof createDatabase>;
