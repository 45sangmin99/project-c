import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { generationAction } from '@project-c/contracts';
import type { Database } from '@project-c/database';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { GenerationController } from './generation.controller.js';

const actor = { id: randomUUID() };
const repair = {
  action: 'repair',
  key: randomUUID(),
  id: randomUUID(),
} as const;

function controller(options: { ready?: boolean; held?: boolean } = {}) {
  const dialect = new PgDialect();
  const queries: string[] = [];
  const records: Array<{ actor: string; digest: string }> = [];
  const tx = {
    async execute(query: SQL) {
      const { sql, params } = dialect.sqlToQuery(query);
      queries.push(sql);
      if (sql.includes('from rastra_changes')) return { rows: records };
      if (sql.includes('from rastra_settings')) {
        return {
          rows: [
            {
              online: true,
              capacity: true,
              revision: 1,
              repairReady: options.ready ?? true,
            },
          ],
        };
      }
      if (sql.includes('insert into rastra_jobs')) {
        expect(sql).toContain("j.state='HOLD'");
        expect(sql).toContain('j.publication is null');
        expect(sql).toContain('j.report is null and j.error in');
        expect(sql).toContain("'FORMAT','REVIEW_LENGTH'");
        expect(sql).toContain("'recoverReview',report is null");
        expect(sql).toContain(
          "application_name='rastra-worker-assessments-v3'",
        );
        expect(sql).toContain("set state='SUPERSEDED'");
        expect(sql).toContain('revision+1');
        expect(params).toContain(repair.id);
        return { rows: options.held === false ? [] : [{ id: repair.key }] };
      }
      if (sql.includes('insert into rastra_changes')) {
        const [, user, action, target, payload] = params;
        expect([action, target]).toEqual(['repair', repair.key]);
        records.push({
          actor: String(user),
          digest: JSON.parse(String(payload)).digest,
        });
      }
      return { rows: [] };
    },
  };
  const db = {
    transaction: (run: (t: typeof tx) => unknown) => run(tx),
  } as unknown as Database;
  return { api: new GenerationController(db), queries };
}

test('자동 수정은 검수 결과와 초안을 서버에서만 읽고 같은 요청에 같은 수정본을 반환한다', async () => {
  expect(
    generationAction.safeParse({ ...repair, report: { issues: [] } }).success,
  ).toBe(false);
  expect(
    generationAction.safeParse({ ...repair, recoverReview: true }).success,
  ).toBe(false);
  const { api, queries } = controller();
  const action = generationAction.parse(repair);
  await expect(api.command(action, actor)).resolves.toEqual({ id: repair.key });
  await expect(api.command(action, actor)).resolves.toEqual({ id: repair.key });
  await expect(
    api.command({ ...repair, id: randomUUID() }, actor),
  ).rejects.toThrow(ConflictException);
  await expect(api.command(action, { id: randomUUID() })).rejects.toThrow(
    ConflictException,
  );
  expect(
    queries.filter((q) => q.includes('insert into rastra_jobs')),
  ).toHaveLength(1);
  expect(queries.join(' ')).not.toContain("state='READY'");
});

test('구형 워커 또는 이미 처리된 원본에는 수정을 등록하지 않는다', async () => {
  const { api, queries } = controller({ ready: false });
  await expect(api.command(repair, actor)).rejects.toThrow(
    ServiceUnavailableException,
  );
  expect(queries.join(' ')).not.toContain('insert into rastra_jobs');
  const other = controller({ held: false });
  await expect(other.api.command(repair, actor)).rejects.toThrow(
    ConflictException,
  );
  expect(other.queries.join(' ')).not.toContain('insert into rastra_changes');
});
