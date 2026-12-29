import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CONSENT_NOTICE_VERSION,
  assessmentDataSchema,
  proctoringSessionSchema,
  getRequiredConsents,
  examSessionSchema,
  type Assessment,
  type Trace,
} from '@project-c/contracts';
import {
  type Database,
  memberships,
  examInvites,
  proctoringPhones,
} from '@project-c/database';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createExamRow,
  createMember,
  type Member,
  testKeys,
} from '../identity/members.fixture.js';

import { pretendPreparation } from '../proctoring/photos/pretend-preparation.fixture.js';
import { ProctoringService } from '../proctoring/proctoring.service.js';
import { AssessmentWorkService } from './assessment-work.service.js';

let app: INestApplication;
let url: string;
let owner: Member;
let candidate: Member;
let outsider: Member;
let org: string;
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.listen(0, '127.0.0.1');
  url = (await app.getUrl()) + '/api';
  const db = app.get<Database>(DATABASE);
  owner = await createMember(db);
  candidate = await createMember(db);
  outsider = await createMember(db);
  org = (await createExamRow(db)).organizationId;
  await db
    .insert(memberships)
    .values({ organizationId: org, userId: owner.id });
});
afterAll(async () => {
  await app.close();
});
function call(path: string, member?: Member, input?: unknown) {
  return fetch(url + path, {
    method: input ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      cookie: member?.cookie ?? '',
    },
    body: JSON.stringify(input),
  });
}
const root = '/company/assessments';
function makePlan(): Assessment {
  return {
    id: randomUUID(),
    jobRole: '마케터',
    title: '실무 평가',
    version: 1,
    updatedAt: new Date().toISOString(),
    status: 'open',
    step: 4,
    idealCandidate: '정확한 수치',
    expectations: [
      { id: 'e', description: '검토', reasoning: '근거', skills: ['결과물'] },
    ],
    focusSkills: ['결과물'],
    weights: {
      설계: 0,
      결과물: 100,
      검증: 0,
      소통: 0,
      이해도: 0,
      '리소스 활용': 0,
    },
    deadline: '2099-01-01',
    timeLimitMinutes: 50,
    applicants: [{ id: randomUUID(), name: '테스터' }],
    problems: [
      {
        id: 'p',
        title: '검산',
        scenario: '성과',
        instructions: '계산',
        hiddenConditions: ['비공개 조건'],
        deliverables: ['결과'],
        resources: [{ name: '원본', content: '1+1' }],
        estimatedMinutes: 30,
        checks: ['2건', '검색', '소셜', '보고'].map((label) => ({
          label,
          alternatives: [label],
        })),
        criteria: [
          {
            id: 'c',
            skill: '결과물',
            name: '검산',
            axis: '기술',
            gate: 'functional',
            maxPoints: 100,
            minimumPassRate: 100,
            isMandatory: true,
            description: '정답',
            expectationIds: ['e'],
            scoringGuide: '채점 기준',
          },
        ],
      },
    ],
  };
}

test('초안 수정과 발행은 담당자 권한과 같은 버전에서만 가능하고 발행본은 고정된다', async () => {
  const assessment = makePlan();
  const path = root + '/' + assessment.id;
  const data = { organizationId: org, assessment, revision: 0 };
  const draft = { ...data, assessment: { ...assessment, status: 'draft' } };
  expect((await call(root)).status).toBe(401);
  expect((await call(root, outsider, draft)).status).toBe(404);
  expect((await call(root, owner, draft)).status).toBe(201);
  expect((await call(path, outsider)).status).toBe(404);
  const loaded = assessmentDataSchema.parse(
    await (await call(path, owner)).json(),
  );
  expect(loaded.assessments[0].status).toBe('draft');
  expect(loaded.invites).toEqual({});
  expect((await call(root, owner, data)).status).toBe(409);
  expect((await call(root, owner, { ...data, revision: 1 })).status).toBe(201);
  expect((await call(root, owner, { ...draft, revision: 2 })).status).toBe(409);
});

test('초대 동의 → 재접속 → 제출 → 서버 채점 → 담당자 검토, 브라우저 간에 저장하며 정답과 다른 기업 기록을 차단한다', async () => {
  const assessment = makePlan();
  const path = root + '/' + assessment.id;
  expect(
    (await call(root, owner, { organizationId: org, assessment, revision: 0 }))
      .status,
  ).toBe(201);
  const data = assessmentDataSchema.parse(
    await (await call(root, owner)).json(),
  );
  const person = data.assessments.find((a) => a.id === assessment.id)!
    .applicants[0];
  const report = path + '/applicants/' + person.id;
  const invite = '/invites/' + data.invites[person.id];
  const start = invite + '/assessment/start';
  const events = invite + '/assessment/events';
  expect((await call(start, candidate, {})).status).toBe(404);
  expect(
    (
      await call(invite + '/claim', candidate, {
        consents: ['records'],
        noticeVersion: CONSENT_NOTICE_VERSION,
      })
    ).status,
  ).toBe(204);
  expect((await call(start, outsider, {})).status).toBe(404);
  const response = await call(start, candidate, {});
  expect(response.status).toBe(200);
  const session = examSessionSchema.parse(await response.json());
  expect(session.exam.problems[0].requirements).toEqual(['검산']);
  expect(JSON.stringify(session)).not.toMatch(
    /비공개 조건|scoringGuide|minimumPassRate|alternatives/,
  );
  const trace: Trace = {
    problemId: 'p',
    id: 'submit',
    actor: 'applicant',
    type: 'submission',
    timestamp: session.attempt.startedAt,
    input: '제출',
    output: '2건 검색 소셜 보고',
    fileName: null,
    parentId: null,
  };
  const batch = { offset: 0, traces: [trace], finish: false };
  expect((await call(events, outsider, batch)).status).toBe(404);
  expect(
    (await call(events, candidate, { ...batch, results: [] })).status,
  ).toBe(400);
  expect((await call(events, candidate, batch)).status).toBe(200);
  expect((await call(events, candidate, batch)).status).toBe(409);
  expect(
    (
      await call(events, candidate, {
        ...batch,
        offset: 1,
        traces: [{ ...trace, id: 'late' }],
      })
    ).status,
  ).toBe(409);
  const resumed = examSessionSchema.parse(
    await (await call(start, candidate, {})).json(),
  );
  expect(resumed.attempt.traces).toEqual([trace]);
  const answer = {
    ...trace,
    id: 'why',
    parentId: 'submit',
    type: 'answer',
    output: '원본 확인',
  };
  expect(
    (
      await call(events, candidate, {
        offset: 1,
        traces: [answer],
        finish: true,
      })
    ).status,
  ).toBe(200);
  expect((await call(start, candidate, {})).status).toBe(409);
  expect((await call(report, candidate)).status).toBe(404);
  expect((await call(report, outsider)).status).toBe(404);
  const list = assessmentDataSchema.parse(
    await (await call(root, owner)).json(),
  );
  expect(list.attempts.find((a) => a.id === person.id)?.traces).toEqual([]);
  const comparison = assessmentDataSchema.parse(
    await (await call(path, owner)).json(),
  );
  expect(comparison.attempts[0].traces[0].output).toContain('검색');
  const before = assessmentDataSchema.parse(
    await (await call(report, owner)).json(),
  );
  expect(before.attempts[0].results[0].rate).toBe(100);
  expect(before.attempts[0].traces).toHaveLength(2);
  const review = {
    revision: 0,
    result: {
      ...before.attempts[0].results[0],
      rate: 75,
      reasoning: '직접 확인',
    },
  };
  expect((await call(report + '/review', outsider, review)).status).toBe(404);
  expect((await call(report + '/review', owner, review)).status).toBe(204);
  expect((await call(report + '/review', owner, review)).status).toBe(409);
  const after = assessmentDataSchema.parse(
    await (await call(report, owner)).json(),
  );
  expect(after.attempts[0].results[0].rate).toBe(75);
  expect(after.reviews[0].results[0].rate).toBe(100);
  const db = app.get<Database>(DATABASE);
  await db
    .update(examInvites)
    .set({
      startedAt: sql`now()-interval '92 days'`,
      finishedAt: sql`now()-interval '91 days'`,
    })
    .where(eq(examInvites.id, person.id));
  await app.get(AssessmentWorkService).deleteExpired();
  const expired = assessmentDataSchema.parse(
    await (await call(report, owner)).json(),
  );
  expect(expired.attempts).toHaveLength(0);
  expect(expired.reviews).toHaveLength(0);
});

test('5단계에서 발행한 감독 평가는 장비 준비와 동의를 확인하고 모델 설정과 시작 시각을 재접속에도 유지한다', async () => {
  const db = app.get<Database>(DATABASE);
  const assessment: Assessment = {
    ...makePlan(),
    step: 5,
    isProctored: true,
    tools: { assistant: 'off', 'claude-code': null, codex: '테스트 모델' },
  };
  expect(
    (await call(root, owner, { organizationId: org, assessment, revision: 0 }))
      .status,
  ).toBe(201);
  const saved = assessmentDataSchema.parse(
    await (await call(root + '/' + assessment.id, owner)).json(),
  );
  const plan = saved.assessments[0];
  expect(plan).toMatchObject({
    step: 5,
    isProctored: true,
    tools: assessment.tools,
  });
  const token = saved.invites[plan.applicants[0].id];
  const path = '/invites/' + token;
  const start = path + '/assessment/start';
  const claim = path + '/claim';
  const invitation = await call(path, candidate);
  expect(invitation.status).toBe(200);
  const overview = await invitation.json();
  expect(overview).toMatchObject({
    tools: assessment.tools,
    isProctored: true,
  });
  expect(overview).not.toHaveProperty('problems');
  expect(overview).not.toHaveProperty('definition');
  expect(
    (
      await call(claim, candidate, {
        consents: ['records'],
        noticeVersion: CONSENT_NOTICE_VERSION,
      })
    ).status,
  ).toBe(409);
  expect(
    (
      await call(claim, candidate, {
        consents: getRequiredConsents(true),
        noticeVersion: CONSENT_NOTICE_VERSION,
      })
    ).status,
  ).toBe(204);
  expect((await call(start, candidate, {})).status).toBe(409);
  const request = {
    mode: 'exam',
    problemId: 'assessment-' + assessment.id,
    inviteToken: token,
  };
  expect((await call('/proctoring/sessions', outsider, request)).status).toBe(
    403,
  );
  const created = await call('/proctoring/sessions', candidate, request);
  expect(created.status).toBe(201);
  const { id } = proctoringSessionSchema.parse(await created.json());
  expect((await call(start, candidate, {})).status).toBe(409);
  await db.insert(proctoringPhones).values({
    sessionId: id,
    accessTokenHash: randomUUID(),
    seenAt: sql`now()`,
  });
  await pretendPreparation(db, id);
  const proctoring = app.get(ProctoringService);
  const active = await proctoring.startSession(id);
  const first = examSessionSchema.parse(
    await (await call(start, candidate, {})).json(),
  );
  expect(first.attempt.startedAt).toBe(active.startedAt?.toISOString());
  expect(first.exam.tools).toEqual(assessment.tools);
  const reply: Trace = {
    id: 'response',
    problemId: 'p',
    type: 'file-edit',
    actor: 'applicant',
    input: '답안',
    output: '첫 답안',
    parentId: null,
    fileName: '답안.txt',
    timestamp: first.attempt.startedAt,
  };
  expect(
    (
      await call(path + '/assessment/events', candidate, {
        offset: 0,
        traces: [reply],
        finish: false,
      })
    ).status,
  ).toBe(200);
  const second = examSessionSchema.parse(
    await (await call(start, candidate, {})).json(),
  );
  expect(second.attempt.traces).toEqual([reply]);
  expect(second.attempt.startedAt).toEqual(first.attempt.startedAt);
  const submission = {
    ...reply,
    id: 'submit',
    type: 'submission',
    output: '2건 검색 소셜 보고',
  };
  const answer = {
    ...reply,
    id: 'why',
    type: 'answer',
    parentId: 'submit',
    output: '원본 확인',
  };
  const receipt = await call(path + '/assessment/events', candidate, {
    offset: 1,
    traces: [submission, answer],
    finish: true,
  });
  expect(receipt.status).toBe(200);
  expect(await receipt.json()).toMatchObject({ completed: true, count: 3 });
  await proctoring.endSession(id, new Date());
  expect((await call(start, candidate, {})).status).toBe(409);
  const report =
    root + '/' + assessment.id + '/applicants/' + plan.applicants[0].id;
  const reviewed = assessmentDataSchema.parse(
    await (await call(report, owner)).json(),
  );
  expect(reviewed.attempts[0].traces).toEqual([reply, submission, answer]);
  expect(reviewed.attempts[0].results[0].rate).toBe(100);
});

test('응시하던 지원자가 동의를 철회하면 풀이를 지우고 더 저장하지 않으며, 담당자에게는 철회로 나온다', async () => {
  const assessment = makePlan();
  const path = root + '/' + assessment.id;
  expect(
    (await call(root, owner, { organizationId: org, assessment, revision: 0 }))
      .status,
  ).toBe(201);
  const read = async () =>
    assessmentDataSchema.parse(await (await call(path, owner)).json());
  const [person] = (await read()).assessments[0].applicants;
  const invite = '/invites/' + (await read()).invites[person.id];
  await call(invite + '/claim', candidate, {
    consents: ['records'],
    noticeVersion: CONSENT_NOTICE_VERSION,
  });
  expect(
    (await call(invite + '/assessment/start', candidate, {})).status,
  ).toBe(200);
  expect((await read()).attempts).toHaveLength(1);

  expect((await call(invite + '/withdraw', candidate, {})).status).toBe(204);

  const batch = { offset: 0, traces: [], finish: false };
  expect(
    (await call(invite + '/assessment/events', candidate, batch)).status,
  ).toBe(404);
  expect(
    (await call(invite + '/assessment/start', candidate, {})).status,
  ).toBe(404);
  const after = await read();
  expect(after.attempts).toEqual([]);
  expect(after.withdrawn).toEqual([person.id]);
  expect(after.invites[person.id]).toBeUndefined();
});

test('공고별 초안과 발행본을 연결하고 중복 평가와 타 기업 접근을 거절한다', async () => {
  const path = '/company/recruiting/' + org;
  const create = await call(path, owner, {
    type: 'open',
    title: '채용 공고',
    description: '고객 분석',
    idealCandidate: '근거 검증',
    examId: null,
    stages: ['접수', 'AI 평가', '합격', '불합격'],
    ownerId: owner.id,
  });
  expect(create.status).toBe(201);
  const { id: openingId } = await create.json();
  const assessment = { ...makePlan(), jobDescription: '고객 분석' };
  const draft = {
    organizationId: org,
    openingId,
    revision: 0,
    assessment: { ...assessment, status: 'draft' },
  };
  expect((await call(root, outsider, draft)).status).toBe(404);
  expect((await call(root, owner, draft)).status).toBe(201);
  const read = async () =>
    (await (await call(path, owner)).json()).jobs.find(
      (j: { id: string }) => j.id === openingId,
    );
  expect(await read()).toMatchObject({ planId: assessment.id, examId: null });
  expect(
    (
      await call(root, owner, {
        ...draft,
        assessment: { ...draft.assessment, id: randomUUID() },
      })
    ).status,
  ).toBe(409);
  expect(
    (await call(root, owner, { ...draft, revision: 1, assessment })).status,
  ).toBe(201);
  expect(await read()).toMatchObject({
    planId: assessment.id,
    examId: assessment.id,
  });
});
