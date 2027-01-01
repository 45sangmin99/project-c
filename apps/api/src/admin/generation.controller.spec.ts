import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { generationAction } from '@project-c/contracts';
import type { Database } from '@project-c/database';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { UserGuard } from '../identity/user.guard.js';
import { AdminGuard } from './admin.guard.js';
import { GenerationController } from './generation.controller.js';

const actor = { id: randomUUID() };
const repair = {
  action: 'repair',
  key: randomUUID(),
  id: randomUUID(),
} as const;

const removal = {
  action: 'delete',
  key: randomUUID(),
  id: randomUUID(),
  state: 'PUBLISHED',
} as const;

function controller(
  options: {
    ready?: boolean;
    held?: boolean;
    offline?: boolean;
    stale?: 'publication' | 'job';
  } = {},
) {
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
              online: !options.offline,
              stopped: !!options.offline,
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
      if (sql.startsWith('select stamp from rastra_snapshot'))
        return { rows: [{ stamp: 'before' }] };
      if (sql.includes('update public.problems')) {
        expect(params).toContain(removal.id);
        return {
          rows:
            options.stale === 'publication'
              ? []
              : [{ id: 'rastra-' + removal.id }],
        };
      }
      if (sql.includes('update rastra_jobs set snapshot')) {
        expect(params).toContain('before');
      }
      if (sql.startsWith("update rastra_jobs j set state='SUPERSEDED'")) {
        expect(params).toContain(removal.id);
        expect(sql).toContain('j.lease is null');
        return { rows: options.stale === 'job' ? [] : [{ id: removal.id }] };
      }
      if (sql.includes('insert into rastra_changes')) {
        const [, user, action, target, payload] = params;
        expect([action, target]).toEqual(
          params[0] === removal.key
            ? ['delete', removal.id]
            : ['repair', repair.key],
        );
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

test('관리자만 삭제할 수 있고 처리 중인 작업이나 임의의 공개판 지정은 허용하지 않는다', () => {
  expect(Reflect.getMetadata(GUARDS_METADATA, GenerationController)).toEqual([
    UserGuard,
    AdminGuard,
  ]);
  for (const state of [
    'QUEUED',
    'RUNNING',
    'READY',
    'PREPARING',
    'SUPERSEDED',
  ]) {
    expect(generationAction.safeParse({ ...removal, state }).success).toBe(
      false,
    );
  }
  expect(
    generationAction.safeParse({ ...removal, problemId: 'musinsa' }).success,
  ).toBe(false);
});

test('워커 중지 중에도 생성한 현재 공개판만 한 번 내리고 기존 응시 자료는 유지한다', async () => {
  const { api, queries } = controller({ offline: true });
  const action = generationAction.parse(removal);
  for (let i = 0; i < 2; i++) {
    await expect(api.command(action, actor)).resolves.toEqual({
      id: removal.id,
    });
  }
  await expect(api.command(action, { id: randomUUID() })).rejects.toThrow(
    ConflictException,
  );
  await expect(
    api.command({ ...removal, state: 'HOLD' }, actor),
  ).rejects.toThrow(ConflictException);
  const updates = queries.filter((q) => q.includes('update public.problems'));
  expect(updates).toHaveLength(1);
  expect(updates[0]).toContain('set listed=false');
  expect(updates[0]).toContain("v.details->>'origin'='rastra'");
  expect(updates[0]).toContain('p.current_version_id=v.id');
  expect(queries.join(' ')).toContain('update rastra_jobs set snapshot');
  expect(queries.join(' ')).not.toMatch(
    /delete from|update public\.problem_versions/i,
  );
  expect(
    queries.filter((q) => q.includes('insert into rastra_changes')),
  ).toHaveLength(1);
});

test.each(['PASSED', 'HOLD', 'FAILED', 'UPLOAD_FAILED'])(
  '%s 삭제는 공개 목록을 건드리지 않고 해당 작업만 숨긴다',
  async (state) => {
    const { api, queries } = controller();
    await expect(
      api.command(generationAction.parse({ ...removal, state }), actor),
    ).resolves.toEqual({ id: removal.id });
    const sql = queries.join(' ');
    expect(sql).toContain("set state='SUPERSEDED'");
    expect(sql).not.toMatch(/update public\.|delete from|set snapshot/i);
    if (state === 'UPLOAD_FAILED') {
      expect(sql).toContain("j.state='PREPARING'");
      expect(sql).toContain("v.state='FAILED'");
      expect(sql).toContain("v.details->>'origin'='rastra'");
    } else {
      expect(sql).toContain(
        "j.state in ('HOLD','FAILED','PASSED') and j.publication is null",
      );
    }
  },
);

test.each(['publication', 'job'] as const)(
  '삭제 중 %s 상태가 바뀌면 충돌 처리하고 성공을 기록하지 않는다',
  async (stale) => {
    const { api, queries } = controller({ stale });
    await expect(api.command(removal, actor)).rejects.toThrow(
      ConflictException,
    );
    expect(queries.join(' ')).not.toContain('insert into rastra_changes');
    if (stale === 'publication')
      expect(queries.join(' ')).not.toContain('update rastra_jobs');
  },
);
