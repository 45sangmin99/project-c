import { ServiceUnavailableException } from '@nestjs/common';
import { createDatabase, type Database } from '@project-c/database';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  createSeparateTables,
  type SeparateTables,
} from '../proctoring/separate-tables.fixture.js';
import { HealthController } from './health.controller.js';

let tables: SeparateTables;
let unreachable: Database;

beforeAll(async () => {
  tables = await createSeparateTables();
  unreachable = createDatabase('postgres://nobody@127.0.0.1:1/none');
});

afterAll(async () => {
  await unreachable.$client.end();
  await tables.db.$client.end();
  await tables.drop();
});

test('테이블이 있는 DB에 연결되면 준비된 것이다', async () => {
  await expect(new HealthController(tables.db).checkReady()).resolves.toEqual({
    service: 'api',
    status: 'ok',
  });
});

test('DB에 연결되지 않으면 이유를 숨기고 503으로 알린다', async () => {
  await expect(new HealthController(unreachable).checkReady()).rejects.toThrow(
    ServiceUnavailableException,
  );
});

test('기업 평가 테이블이 하나라도 빠지면 503으로 알린다', async () => {
  await tables.db.execute(
    sql`alter table assessment_reviews rename to missing_reviews`,
  );
  try {
    await expect(new HealthController(tables.db).checkReady()).rejects.toThrow(
      ServiceUnavailableException,
    );
  } finally {
    await tables.db.execute(
      sql`alter table missing_reviews rename to assessment_reviews`,
    );
  }
});
