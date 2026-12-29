import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  companyExamsSchema,
  CONSENT_NOTICE_VERSION,
  consentKindSchema,
  EXAM_DRAFT_KEY_PREFIX,
  examInviteSchema,
  proctoringSessionSchema,
  segmentUploadSchema,
} from '@project-c/contracts';
import {
  attemptSnapshots,
  type Database,
  examConsents,
  examInvites,
  proctoringAccessLogs,
  proctoringPhones,
  proctoringSessions,
} from '@project-c/database';
import { asc, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { AssessmentWorkService } from '../exams/assessment-work.service.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createInvite,
  createMember,
  createReviewer,
  type ExamChanges,
  type Member,
  type Reviewer,
  testKeys,
} from '../identity/members.fixture.js';
import { pretendPreparation } from './photos/pretend-preparation.fixture.js';
import { ProctoringService } from './proctoring.service.js';
import { RecordingStorage } from './recording-storage.js';
import { getSessionPrefix } from './session-files.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const VIDEO = Buffer.from('영상 대신 쓰는 내용');

let app: INestApplication;
let baseUrl: string;
let db: Database;
let reviewer: Reviewer;

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  await app.get(RecordingStorage).createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api`;
  db = app.get<Database>(DATABASE);
  reviewer = await createReviewer(db);
});

afterAll(async () => {
  await app.close();
});

function call(
  method: string,
  path: string,
  cookie: string,
  body?: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      cookie,
      'content-type': 'application/json',
      'x-forwarded-for': '198.51.100.7, 203.0.113.9',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

interface StartedExam {
  readonly token: string;
  readonly sessionId: string;
  readonly segmentId: string;
  readonly member: Member;
  readonly cookie: string;
}

/** 영상 조각 하나를 올린 응시 */
async function startExam(changes: ExamChanges = {}): Promise<StartedExam> {
  const member = await createMember(db);
  const token = await createInvite(db, member, {
    organizationId: reviewer.organizationId,
    ...changes,
  });
  const created = await call('POST', '/proctoring/sessions', member.cookie, {
    mode: 'exam',
    problemId: '1003',
    inviteToken: token,
  });
  expect(created.status).toBe(201);
  const { id: sessionId } = proctoringSessionSchema.parse(await created.json());
  const cookie = `${created.headers.get('set-cookie')?.split(';')[0]}; ${member.cookie}`;
  await db.insert(proctoringPhones).values({
    sessionId,
    accessTokenHash: randomUUID(),
    seenAt: sql`now()`,
  });
  await pretendPreparation(db, sessionId);
  const path = `/proctoring/sessions/${sessionId}`;
  const started = await call('POST', `${path}/start`, cookie);
  expect(started.status).toBe(200);
  const segmentId = randomUUID();
  const reserved = await call('POST', `${path}/segments`, cookie, {
    id: segmentId,
    channel: 'camera',
    startedAt: proctoringSessionSchema.parse(await started.json()).startedAt,
    durationMs: 10_000,
    mimeType: 'video/webm',
    byteSize: VIDEO.length,
  });
  const { uploadUrl } = segmentUploadSchema.parse(await reserved.json());
  const uploaded = await fetch(uploadUrl ?? '', {
    method: 'PUT',
    headers: { 'content-type': 'video/webm', 'if-none-match': '*' },
    body: new Uint8Array(VIDEO),
  });
  expect(uploaded.status).toBe(200);
  const confirmed = await call(
    'POST',
    `${path}/segments/${segmentId}/confirm`,
    cookie,
  );
  expect(confirmed.status).toBe(204);
  return { token, sessionId, segmentId, member, cookie };
}

const saveDraft = ({ id }: Member, key: string) =>
  db
    .insert(attemptSnapshots)
    .values({ userId: id, key, state: 'in-progress', value: { files: [] } });

const findDrafts = async ({ id }: Member) =>
  (
    await db
      .select({ key: attemptSnapshots.key })
      .from(attemptSnapshots)
      .where(eq(attemptSnapshots.userId, id))
      .orderBy(asc(attemptSnapshots.key))
  ).map(({ key }) => key);

const findVideoSize = ({ sessionId, segmentId }: StartedExam) =>
  app
    .get(RecordingStorage)
    .findByteSize(`${getSessionPrefix(sessionId)}segments/${segmentId}`);

test('동의를 철회하면 바로 볼 수 없고, 정리 작업이 영상과 기록과 풀이를 지우며, 철회한 사실만 남는다', async () => {
  const exam = await startExam();
  const { token, sessionId, segmentId, member, cookie } = exam;
  const examDraft = `${EXAM_DRAFT_KEY_PREFIX}1003`;
  const practiceDraft = 'project-c:solver:practice:1003';
  await saveDraft(member, examDraft);
  await saveDraft(member, practiceDraft);
  const video = `/proctoring/sessions/${sessionId}/segments/${segmentId}/video`;
  expect((await call('GET', video, reviewer.cookie)).status).toBe(302);
  expect(await findVideoSize(exam)).toBe(VIDEO.length);

  expect(
    (await call('POST', `/invites/${token}/withdraw`, member.cookie)).status,
  ).toBe(204);
  // 응답을 받지 못해 다시 눌러도 된다.
  expect(
    (await call('POST', `/invites/${token}/withdraw`, member.cookie)).status,
  ).toBe(204);

  for (const user of [reviewer.cookie, cookie]) {
    expect((await call('GET', video, user)).status).toBeGreaterThanOrEqual(400);
  }
  const record = `/proctoring/invites/${token}/record`;
  expect((await call('GET', record, reviewer.cookie)).status).toBe(404);
  // 풀던 창이 남아 있어도 더 올릴 수 없다.
  expect(
    (await call('GET', `/proctoring/sessions/${sessionId}`, cookie)).status,
  ).toBe(404);
  expect(await findDrafts(member)).toEqual([practiceDraft]);

  await app.get(ProctoringService).deleteExpiredSessions();
  expect(await findVideoSize(exam)).toBeNull();

  const claim = await call('POST', `/invites/${token}/claim`, member.cookie, {
    consents: consentKindSchema.options,
    noticeVersion: CONSENT_NOTICE_VERSION,
  });
  expect(claim.status).toBe(409);
  const again = await call('POST', '/proctoring/sessions', member.cookie, {
    mode: 'exam',
    problemId: '1003',
    inviteToken: token,
  });
  expect(again.status).toBe(409);

  const invite = await call('GET', `/invites/${token}`, member.cookie);
  expect(examInviteSchema.parse(await invite.json()).hasWithdrawn).toBe(true);
  const company = await call('GET', '/company/exams', reviewer.cookie);
  const applicants = companyExamsSchema
    .parse(await company.json())
    .exams.flatMap((row) => row.applicants);
  expect(
    applicants.find(({ inviteToken }) => inviteToken === token)?.hasWithdrawn,
  ).toBe(true);
  const consents = await db
    .select({ kind: examConsents.kind })
    .from(examConsents)
    .where(eq(examConsents.userId, member.id));
  expect(consents).toHaveLength(consentKindSchema.options.length);
});

test('남의 시험은 철회할 수 없고, 누가 철회했는지는 본인에게만 알린다', async () => {
  const member = await createMember(db);
  const other = await createMember(db);
  const token = await createInvite(db, member);
  const path = `/invites/${token}/withdraw`;
  expect((await call('POST', path, '')).status).toBe(401);
  expect((await call('POST', path, other.cookie)).status).toBe(404);
  expect((await call('POST', path, member.cookie)).status).toBe(204);
  const seen = await call('GET', `/invites/${token}`, other.cookie);
  expect(examInviteSchema.parse(await seen.json()).hasWithdrawn).toBe(false);
});

test('감독 기록은 기업이 정한 날까지 두고, 영상은 그보다 오래 두지 않는다', async () => {
  const findDays = async (retentionDays: number) => {
    const { sessionId } = await startExam({ retentionDays });
    const [days] = await db
      .select({
        records: sql<number>`extract(day from ${proctoringSessions.expiresAt} - ${proctoringSessions.startedAt})::int`,
        files: sql<number>`extract(day from ${proctoringSessions.filesExpireAt} - ${proctoringSessions.startedAt})::int`,
      })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, sessionId));
    return days;
  };
  expect(await findDays(30)).toEqual({ records: 30, files: 14 });
  expect(await findDays(7)).toEqual({ records: 7, files: 7 });
});

test('보관 기간이 지난 시험의 풀이를 지우고, 같은 문제로 본 다른 시험이 남아 있으면 지우지 않는다', async () => {
  const draft = `${EXAM_DRAFT_KEY_PREFIX}1003`;
  const createFinished = async (member: Member, daysAgo: number) => {
    const token = await createInvite(db, member, { retentionDays: 30 });
    const at = sql`now() - make_interval(days => ${daysAgo})`;
    await db
      .update(examInvites)
      .set({ state: 'completed', startedAt: at, finishedAt: at })
      .where(eq(examInvites.token, token));
  };
  const [expired, kept, both, untouched] = await Promise.all(
    Array.from({ length: 4 }, () => createMember(db)),
  );
  await createFinished(expired, 31);
  await createFinished(kept, 29);
  await createFinished(both, 31);
  await createFinished(both, 1);
  await createInvite(db, untouched);
  for (const member of [expired, kept, both, untouched]) {
    await saveDraft(member, draft);
  }

  await app.get(AssessmentWorkService).deleteExpired();

  expect(await findDrafts(expired)).toEqual([]);
  for (const member of [kept, both, untouched]) {
    expect(await findDrafts(member)).toEqual([draft]);
  }
});

test('담당자가 본 것만 누가 어디에서 무엇을 봤는지 남긴다', async () => {
  const { token, sessionId, segmentId, cookie } = await startExam();
  const outsider = await createReviewer(db);
  const video = `/proctoring/sessions/${sessionId}/segments/${segmentId}/video`;
  const findLogs = () =>
    db
      .select({
        viewerId: proctoringAccessLogs.viewerId,
        action: proctoringAccessLogs.action,
        sessionId: proctoringAccessLogs.sessionId,
        fileId: proctoringAccessLogs.fileId,
        ipAddress: proctoringAccessLogs.ipAddress,
      })
      .from(proctoringAccessLogs)
      .innerJoin(examInvites, eq(examInvites.id, proctoringAccessLogs.inviteId))
      .where(eq(examInvites.token, token))
      .orderBy(asc(proctoringAccessLogs.id));

  expect((await call('GET', video, cookie)).status).toBe(302);
  expect((await call('GET', video, outsider.cookie)).status).toBe(404);
  expect(await findLogs()).toEqual([]);

  const record = `/proctoring/invites/${token}/record`;
  expect((await call('GET', record, reviewer.cookie)).status).toBe(200);
  expect((await call('GET', video, reviewer.cookie)).status).toBe(302);
  const seen = { viewerId: reviewer.id, ipAddress: '203.0.113.9' };
  expect(await findLogs()).toEqual([
    { ...seen, action: 'record-viewed', sessionId: null, fileId: null },
    { ...seen, action: 'video-played', sessionId, fileId: segmentId },
  ]);

  // 현황판의 카드에서 정지 화면만 본 것은 재생과 구별한다.
  const stills = `/proctoring/invites/${token}/stills?at=${new Date().toISOString()}`;
  const still = `/proctoring/sessions/${sessionId}/segments/${segmentId}/still`;
  expect((await call('GET', stills, reviewer.cookie)).status).toBe(200);
  expect((await call('GET', still, reviewer.cookie)).status).toBe(302);
  expect((await call('GET', still, cookie)).status).toBe(404);
  expect((await findLogs()).slice(2)).toEqual([
    { ...seen, action: 'stills-listed', sessionId: null, fileId: null },
    { ...seen, action: 'still-viewed', sessionId, fileId: segmentId },
  ]);
});
