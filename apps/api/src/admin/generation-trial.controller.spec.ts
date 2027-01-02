import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import {
  generationCatalogQuery,
  type GenerationAction,
} from '@project-c/contracts';
import type { Database } from '@project-c/database';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createHash, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { UserGuard } from '../identity/user.guard.js';
import { TRIAL_ADMIN_ID } from './generation.controller.js';
import { GenerationTrialController } from './generation-trial.controller.js';

const actor = { id: TRIAL_ADMIN_ID };
const slot = randomUUID();
const scope = createHash('sha256').update(slot).digest('hex');
const query = generationCatalogQuery.parse({ view: 'all' });
const create: Extract<GenerationAction, { action: 'create' }> = {
  action: 'create',
  key: randomUUID(),
  prompt: '물류 지원 대상 비교',
  assessment: 'application',
  kind: 'auto',
  level: '중급',
  ids: [],
};
const remove: GenerationAction = {
  action: 'delete',
  key: randomUUID(),
  id: create.key,
  state: 'PASSED',
};

beforeEach(() => {
  vi.stubEnv('WORKSPACE_WEB_ORIGIN', 'https://sphinxjudge.duckdns.org');
  vi.stubEnv('SPHINX_TRIAL_GENERATION', 'true');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

function fixture(
  options: {
    enabled?: boolean;
    busy?: boolean;
    calls?: number;
    online?: boolean;
    capacity?: boolean;
    missing?: boolean;
  } = {},
) {
  const dialect = new PgDialect();
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const changes = new Map<unknown, object>();
  const sample = {
    id: create.key,
    state: 'PASSED',
    created: '2027-01-01',
    error: null,
    published: null,
    revision: 1,
    title: '물류 과제',
    previewStage: null,
  };
  const db = {
    async execute(statement: SQL) {
      const compiled = dialect.sqlToQuery(statement);
      queries.push(compiled);
      const { sql, params } = compiled;
      if (sql.includes('sphinx_demo_admin.enabled'))
        return { rows: options.enabled === false ? [] : [{}] };
      if (sql.includes('from rastra_settings'))
        return {
          rows: [
            {
              online: options.online ?? true,
              assessmentReady: true,
              capacity: options.capacity ?? true,
              stopped: false,
              revision: 1,
              calls: options.calls ?? 1,
              busy: options.busy ?? false,
            },
          ],
        };
      if (sql.includes('select j.id from rastra_jobs j')) {
        expect(sql).toContain('for update of j');
        expect(sql).toContain("j.draft->>'mode'='raon'");
        expect(sql).toContain("j.draft->>'author'='raon-1-mini'");
        expect(sql).toContain('cardinality(j.versions)=0');
        expect(sql).toContain("sp.source='Sphinx 자체 실습'");
        expect(sql).toContain("v.details->>'origin'='rastra'");
        expect(sql).toContain('sp.current_version_id=sv.id');
        expect(sql).toContain("v.rights='serve'");
        return { rows: options.missing ? [] : [{ id: params[0] }] };
      }
      if (sql.includes("c.payload->>'trial'")) {
        expect(sql).toContain("j.state<>'SUPERSEDED'");
        expect(sql).toContain('c.target=j.id and c.actor=j.actor');
        expect(params).toContain(TRIAL_ADMIN_ID);
        const own = params.includes(scope);
        if (sql.includes('with available as')) {
          expect(sql).toContain('is true as manageable');
          expect(sql).toContain("sp.source='Sphinx 자체 실습'");
          expect(sql).toContain("j.draft->>'mode'='raon'");
          return {
            rows: [
              {
                catalog: {
                  all: 1,
                  public: 0,
                  draft: 1,
                  total: 1,
                  page: 1,
                  pageSize: 15,
                },
                jobs: [{ ...sample, manageable: true, canInspect: own }],
              },
            ],
          };
        }
        expect(sql).toContain(
          "jsonb_set(j.report,'{duplicate,matches}','[]'::jsonb)",
        );
        return {
          rows: own
            ? [
                {
                  ...sample,
                  draft: null,
                  report: null,
                  prompt: create.prompt,
                  parent: null,
                },
              ]
            : [],
        };
      }
      if (
        sql.includes("update rastra_jobs j set state='SUPERSEDED'") ||
        sql.includes("update rastra_jobs j set state='READY'")
      )
        return { rows: [{ id: create.key }] };
      if (sql.includes('from rastra_changes where id='))
        return { rows: changes.has(params[0]) ? [changes.get(params[0])] : [] };
      if (sql.includes('insert into rastra_jobs')) {
        expect(params).toContain(TRIAL_ADMIN_ID);
        expect(params).toContainEqual(expect.stringContaining('"mode":"raon"'));
        return { rows: [{ id: create.key }] };
      }
      if (sql.includes('insert into rastra_changes')) {
        const [id, user, , , payload] = params;
        changes.set(id, { actor: user, ...JSON.parse(String(payload)) });
      }
      if (
        sql.includes('select 1 from rastra_jobs') &&
        sql.includes('and actor=')
      )
        return { rows: [{}] };
      return { rows: [] };
    },
    transaction: (work: (tx: unknown) => unknown) => work(db),
  };
  const connection = db as unknown as Database;
  return {
    api: new GenerationTrialController(connection),

    queries,
  };
}

test('공용 dev 명시 설정·회원 인증·테스트 관리자 활성화·브라우저 키를 모두 요구한다', async () => {
  expect(
    Reflect.getMetadata(GUARDS_METADATA, GenerationTrialController),
  ).toEqual([UserGuard]);
  const { api, queries } = fixture();
  await expect(
    api.dashboard({ id: randomUUID() }, slot, query),
  ).rejects.toMatchObject({ status: 404 });
  await expect(api.dashboard(actor, '', query)).rejects.toMatchObject({
    status: 404,
  });
  vi.stubEnv('SPHINX_TRIAL_GENERATION', 'false');
  await expect(api.dashboard(actor, slot, query)).rejects.toMatchObject({
    status: 404,
  });
  vi.stubEnv('SPHINX_TRIAL_GENERATION', 'true');
  vi.stubEnv('WORKSPACE_WEB_ORIGIN', 'https://other.example');
  await expect(api.dashboard(actor, slot, query)).rejects.toMatchObject({
    status: 404,
  });
  expect(queries).toHaveLength(0);
  vi.stubEnv('WORKSPACE_WEB_ORIGIN', 'https://sphinxjudge.duckdns.org');
  await expect(
    fixture({ enabled: false }).api.dashboard(actor, slot, query),
  ).rejects.toMatchObject({ status: 404 });
});

test('브라우저 키는 해시만 보관하고 생성 재요청·목록·상세·삭제의 범위를 분리한다', async () => {
  const { api, queries } = fixture();
  const other = randomUUID();
  await api.command(actor, slot, create);
  await api.command(actor, slot, create);
  expect(
    queries.filter((q) => q.sql.includes('insert into rastra_jobs')),
  ).toHaveLength(1);
  await expect(api.command(actor, other, create)).rejects.toMatchObject({
    status: 409,
  });
  expect(await api.dashboard(actor, slot, query)).toMatchObject({
    health: { preview: false, trialRaon: true, limit: 5 },
    sources: [],
    jobs: [{ previewSource: 'raon' }],
  });
  expect((await api.dashboard(actor, other, query)).jobs).toMatchObject([
    { title: '물류 과제', manageable: true, canInspect: false },
  ]);
  await expect(api.detail(actor, slot, create.key)).resolves.toMatchObject({
    previewSource: 'raon',
  });
  await expect(api.detail(actor, other, create.key)).rejects.toMatchObject({
    status: 404,
  });
  expect(JSON.stringify(queries)).not.toContain(slot);
  expect(JSON.stringify(queries)).not.toContain(other);
});

test('기존 생성기 초안은 다른 탭에서도 검수 통과 후 공개하거나 삭제할 수 있다', async () => {
  const { api, queries } = fixture();
  const other = randomUUID();
  const pub = {
    action: 'publish',
    id: randomUUID(),
    key: randomUUID(),
  } as const;
  await api.command(actor, other, pub);
  await api.command(actor, other, remove);
  await api.command(actor, other, remove);
  const changes = queries.filter((q) => q.sql.includes('update rastra_jobs j'));
  expect(changes).toHaveLength(2);
  for (const change of changes) {
    expect(change.sql).toContain('cardinality(j.versions)=0');
    expect(change.sql).toContain("j.draft->>'mode'='raon'");
    expect(change.sql).toContain("sp.source='Sphinx 자체 실습'");
    expect(change.sql).toContain(
      "sv.details->>'rastraKind'=j.draft->>'assessment'",
    );
  }
  expect(changes[0].sql).toContain("j.state='PASSED'");
  expect(changes[0].params).toContain(pub.id);
  expect(changes[1].sql).toContain("set state='SUPERSEDED'");
  expect(changes[1].params).toContain(remove.id);
});

test('생성기 목록에서 사라진 대상이나 일반 회원의 삭제 요청은 반영하지 않는다', async () => {
  const { api, queries } = fixture({ missing: true });
  await expect(
    api.command({ id: randomUUID() }, slot, remove),
  ).rejects.toMatchObject({ status: 404 });
  await expect(api.command(actor, slot, remove)).rejects.toMatchObject({
    status: 409,
  });
  expect(queries.some((q) => q.sql.includes('update rastra_jobs'))).toBe(false);
});

test.each([
  [{ busy: true }, 409],
  [{ calls: 5 }, 429],
  [{ online: false }, 503],
  [{ capacity: false }, 503],
] as const)(
  '공유 출제 한도와 서버 상태를 지킨다 %o',
  async (options, status) => {
    const { api, queries } = fixture(options);
    await expect(api.command(actor, slot, create)).rejects.toMatchObject({
      status,
    });
    expect(queries.some((q) => q.sql.includes('insert into rastra_jobs'))).toBe(
      false,
    );
  },
);
test('테스트 관리자는 원본 지정·자동 수정·설정 변경을 할 수 없다', async () => {
  const { api, queries } = fixture();
  const publish = {
    action: 'publish',
    key: randomUUID(),
    id: create.key,
  } as const;
  const blocked: GenerationAction[] = [
    { ...create, ids: [randomUUID()] },
    { ...create, assessment: undefined },
    { ...publish, action: 'repair' },

    {
      action: 'settings',
      key: randomUUID(),
      revision: 1,
      publishing: true,
      stopped: false,
      automatic: true,
    },
  ];
  for (const action of blocked)
    await expect(api.command(actor, slot, action)).rejects.toMatchObject({
      status: 422,
    });
  expect(
    queries.some(
      (q) =>
        q.sql.includes('insert into rastra_') ||
        q.sql.includes('update rastra_jobs'),
    ),
  ).toBe(false);
});
