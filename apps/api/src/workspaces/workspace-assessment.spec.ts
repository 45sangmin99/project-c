import { randomUUID } from 'node:crypto';
import { workspaceAssessment, type AssessmentType } from '@project-c/contracts';
import type { Database } from '@project-c/database';
import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { expect, test, vi } from 'vitest';
import { readWorkspaceAssessment } from './workspace-assessment.js';
import { assertOwner, type Attempt } from './workspace-policy.js';

const owner = randomUUID();
const attemptId = randomUUID();
const jobId = randomUUID();
const version = randomUUID();
const objective = '어떤 항목인가요?\n① A\n② B\n③ C\n④ D';
const narrative = '근거를 작성해 주세요.';
function published(assessment: AssessmentType) {
  const paths = assessment === 'knowledge' ? [] : ['brief.pdf', 'evidence.png'];
  if (assessment === 'professional') paths.push('ledger.xlsx', 'events.txt');
  return {
    id: jobId,
    assessment,
    attachments: paths.map((path) => ({
      path,
      body: Buffer.from(path).toString('base64'),
    })),
    draft: {
      assessment,
      candidate: {
        title: '공개 문제',
        minutes: 60,
        background: '판정 결과를 검토합니다.',
        submission:
          assessment === 'professional'
            ? 'report.md 및 corrected.csv'
            : '답안 제출',
        rules: [],
        materials: '',
        questions: [0, 1, 2].map((i) =>
          assessment === 'knowledge' || (assessment === 'application' && !i)
            ? objective
            : narrative,
        ),
        extra: '비공개',
      },
      instructor: { answer: '비공개' },
      verification: { wrong: '비공개' },
    },
  };
}

function scenario(row: unknown, changes: Partial<Attempt> = {}) {
  const attempt = {
    problemId: 'rastra-' + jobId,
    problemVersionId: version,
    generation: 2,
    state: 'RUNNING',
    startedAt: new Date(),
    deadlineAt: new Date(Date.now() + 60000),
    ...changes,
  } as Attempt;
  const owned = vi.fn(async (user: string, id: string) =>
    assertOwner(user === owner && id === attemptId ? attempt : null),
  );
  const execute = vi
    .fn<(statement: SQL) => Promise<{ rows: unknown[] }>>()
    .mockResolvedValue({ rows: row ? [row] : [] });
  const db = { execute } as unknown as Database;
  return {
    read: (user = owner) =>
      readWorkspaceAssessment({ owned, db }, user, attemptId),
    execute,
    query: () => new PgDialect().sqlToQuery(execute.mock.calls[0][0]),
  };
}

test('정정형 활용평가는 지침, 원본과 일치하는 정정 이력 세 가지가 모두 필요하다', async () => {
  const row = published('application');
  const materials = '15:24 | C | AFTER | 140 | 승인';
  Object.assign(row.draft.candidate, {
    answerFormat: 'decision-v1',
    materials,
  });
  await expect(scenario(row).read()).rejects.toThrow();
  row.attachments.push({
    path: 'events.txt',
    body: Buffer.from('다른 이력').toString('base64'),
  });
  await expect(scenario(row).read()).rejects.toThrow();
  row.attachments[2].body = Buffer.from(materials).toString('base64');
  const view = await scenario(row).read();
  expect(view.sheet?.files).toHaveLength(3);
});
test('준비 중에는 유형만 반환하고 지문·첨부·정답은 조회하지 않는다', async () => {
  const s = scenario(published('professional'), {
    state: 'READY',
    startedAt: null,
    deadlineAt: null,
    prepareUntil: new Date(Date.now() + 60000),
  });
  expect(await s.read()).toEqual({
    assessmentType: 'professional',
    sheet: null,
  });
  expect(s.query().sql).not.toMatch(/draft|package|candidate|problem_files/);
});

test.each([
  ['knowledge', 12, 0],
  ['application', 4, 2],
  ['professional', 0, 4],
] as const)(
  '%s 공개판에 고정한 문항과 starter 자료만 내려준다',
  async (kind, count, attachments) => {
    const s = scenario(published(kind));
    const view = workspaceAssessment.parse(await s.read());
    expect(view.assessmentType).toBe(kind);
    expect(view.sheet?.questions.flatMap((item) => item.choices)).toHaveLength(
      count,
    );
    expect(view.sheet?.files).toHaveLength(attachments);
    expect(JSON.stringify(view)).not.toContain('비공개');
    const { sql, params } = s.query();
    expect(params).toEqual([attemptId, owner, version, 2, 'RUNNING']);
    expect(sql).toContain('j.publication=v.id');
    expect(sql).toContain('pf.version_id=v.id');
    expect(sql).toContain("pf.kind='starter'");
    expect(sql).toContain("f->>'kind'='starter'");
    expect(sql).toContain("j.state in ('PUBLISHED','SUPERSEDED')");
    expect(sql).not.toMatch(
      /current_version_id|instructor|verification|correct\.json/,
    );
  },
);

test('다른 사람의 응시와 시작 전·일시 정지·종료된 응시에서는 자료에 접근할 수 없다', async () => {
  const s = scenario(published('knowledge'));
  await expect(s.read(randomUUID())).rejects.toMatchObject({ status: 403 });
  expect(s.execute).not.toHaveBeenCalled();
  for (const changes of [
    { state: 'PREPARING' },
    { state: 'SUBMITTED' },
    { pausedAt: new Date() },
    { endedAt: new Date() },
    { startedAt: null },
    { deadlineAt: new Date(0) },
  ] as const) {
    const closed = scenario(published('knowledge'), changes);
    await expect(closed.read()).rejects.toMatchObject({ status: 403 });
    expect(closed.execute).not.toHaveBeenCalled();
  }
});

test('일반 과제 및 기존 비유형 출제는 원래 풀이 환경을 유지한다', async () => {
  const normal = scenario(null, { problemId: 'other' });
  const empty = { assessmentType: null, sheet: null };
  expect(await normal.read()).toEqual(empty);
  expect(normal.execute).not.toHaveBeenCalled();
  expect(await scenario({ assessment: 'policy' }).read()).toEqual(empty);
});

test('공개판이 일치하지 않거나 필수 자료가 빠지면 기존 과제로 잘못 열지 않는다', async () => {
  const report = published('professional');
  const broken = published('application');
  broken.attachments[0].path = 'correct.json';
  for (const row of [
    null,
    { ...report, attachments: [] },
    broken,
    { ...report, assessment: 'knowledge' },
  ]) {
    await expect(scenario(row).read()).rejects.toMatchObject({ status: 503 });
  }
});
