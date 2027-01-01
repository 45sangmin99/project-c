import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  type ProctoringFiles,
  proctoringPhotosSchema,
  proctoringRecordSchema,
  segmentUploadSchema,
} from '@project-c/contracts';
import {
  type Database,
  proctoringPhones,
  proctoringPhotos,
  proctoringSegments,
  proctoringSessions,
  proctoringStatuses,
  proctoringVerdicts,
} from '@project-c/database';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PgInsertValue, PgUpdateSetSource } from 'drizzle-orm/pg-core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../configure-app.js';
import { DATABASE } from '../database/database.module.js';
import { ACCESS_TOKEN_KEYS } from '../identity/access-token.js';
import {
  createInvite,
  createMember,
  type Member,
  testKeys,
  createReviewer,
  type Reviewer,
  registerInvite,
} from '../identity/members.fixture.js';
import { FileRetentionService } from './file-retention.service.js';
import { FlagSummaryService } from './flags/flag-summary.service.js';
import { StatusService } from './status/status.service.js';
import { getPhotoKey } from './photos/photo-key.js';
import { ProctoringService } from './proctoring.service.js';
import { RecordingStorage } from './recording-storage.js';
import {
  createAccessToken,
  getAccessCookieName,
  getPhoneCookieName,
  hashAccessToken,
} from './session-access.js';
import {
  createSeparateTables,
  type SeparateTables,
} from './separate-tables.fixture.js';
import { getSessionPrefix } from './session-files.js';
import { pretendPreparation } from './photos/pretend-preparation.fixture.js';

// 로컬 PostgreSQL과 저장소가 필요하다. npm run db:up과 npm run db:migrate를 먼저 실행한다.

const CONTENT = Buffer.from('영상 대신 쓰는 내용');
/** 잠금을 기다리는 요청이 그사이에 끝나지 않는 것을 확인하는 시간 */
const WAIT_MS = 300;

let app: INestApplication;
let db: Database;
let tables: SeparateTables;
let storage: RecordingStorage;
let retention: FileRetentionService;
let baseUrl: string;
/** 담당자로 로그인한 브라우저 */
let reviewer: Reviewer;
const sessionIds: string[] = [];
/** 로그인한 응시자 */
let member: Member;

beforeAll(async () => {
  tables = await createSeparateTables();
  ({ db } = tables);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue(db)
    .overrideProvider(ACCESS_TOKEN_KEYS)
    .useValue(testKeys)
    .compile();
  app = module.createNestApplication();
  configureApp(app, { hasDocs: false });
  storage = app.get(RecordingStorage);
  retention = app.get(FileRetentionService);
  await storage.createLocalBucket();
  await app.listen(0, '127.0.0.1');
  baseUrl = `${await app.getUrl()}/api/proctoring`;
  member = await createMember(db);
  reviewer = await createReviewer(db);
});

beforeEach(() => {
  // 저장소가 실패하는 테스트에서 Nest가 적는 오류를 숨긴다.
  app.useLogger(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await Promise.all(
    sessionIds.map((id) => storage.deleteFolder(getSessionPrefix(id))),
  );
  await app.close();
  await tables.drop();
});

type SessionChanges = Partial<PgInsertValue<typeof proctoringSessions>>;

/** 1분 전에 시작해 방금 끝낸 응시와 연결한 휴대폰 */
async function createAttempt({
  inviteToken = `test-${randomUUID()}`,
  startedAt = new Date(Date.now() - 60_000),
  ...changes
}: Omit<SessionChanges, 'inviteToken' | 'startedAt'> & {
  inviteToken?: string | null;
  startedAt?: Date | null;
} = {}) {
  if (inviteToken !== null) {
    await registerInvite(db, reviewer, inviteToken);
  }
  const tokens = { computer: createAccessToken(), phone: createAccessToken() };
  const [{ id }] = await db
    .insert(proctoringSessions)
    .values({
      mode: 'exam',
      problemId: '1003',
      inviteToken,
      userId: member.id,
      accessTokenHash: hashAccessToken(tokens.computer),
      startedAt,
      endedAt: new Date(),
      expiresAt: sql`now() + interval '90 days'`,
      filesExpireAt: sql`now() + interval '14 days'`,
      ...changes,
    })
    .returning({ id: proctoringSessions.id });
  sessionIds.push(id);
  await db.insert(proctoringPhones).values({
    sessionId: id,
    accessTokenHash: hashAccessToken(tokens.phone),
  });
  const cookie = [
    `${getAccessCookieName(id)}=${tokens.computer}`,
    `${getPhoneCookieName(id)}=${tokens.phone}`,
    member.cookie,
  ].join('; ');
  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${baseUrl}/sessions/${id}${path}`, {
      method,
      redirect: 'manual',
      headers: { cookie, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  return { id, inviteToken, startedAt, send };
}
type Attempt = Awaited<ReturnType<typeof createAttempt>>;

function createSegment({ startedAt }: Attempt, channel = 'camera') {
  return {
    id: randomUUID(),
    channel,
    startedAt: (startedAt ?? new Date()).toISOString(),
    durationMs: 10_000,
    mimeType: 'video/webm',
    byteSize: CONTENT.length,
  };
}

const getSegmentsPath = (channel: string) =>
  channel === 'phone' ? '/phone/segments' : '/segments';

function put(url: string, mimeType = 'video/webm'): Promise<Response> {
  return fetch(url, {
    method: 'PUT',
    headers: { 'content-type': mimeType, 'if-none-match': '*' },
    body: new Uint8Array(CONTENT),
  });
}

/** 주소를 받아 저장소에 올리고, 아직 확인하지 않은 조각 */
async function uploadSegment(attempt: Attempt, channel = 'camera') {
  const segment = createSegment(attempt, channel);
  const path = getSegmentsPath(channel);
  const response = await attempt.send('POST', path, segment);
  const { uploadUrl } = segmentUploadSchema.parse(await response.json());
  expect((await put(uploadUrl ?? '')).status).toBe(200);
  return {
    ...segment,
    uploadUrl: uploadUrl ?? '',
    confirmPath: `${path}/${segment.id}/confirm`,
  };
}

async function addSegment(attempt: Attempt, channel = 'camera') {
  const segment = await uploadSegment(attempt, channel);
  const confirmed = await attempt.send('POST', segment.confirmPath);
  expect(confirmed.status).toBe(204);
  return segment;
}

/** 시작하기 전에 올린 사진 */
async function addPhoto({ id: sessionId }: Attempt): Promise<string> {
  const id = randomUUID();
  await db.insert(proctoringPhotos).values({
    id,
    sessionId,
    kind: 'desk',
    mimeType: 'image/jpeg',
    byteSize: CONTENT.length,
    uploadedAt: sql`now()`,
    foundObjects: [
      { name: 'book', score: 0.5, box: { x: 0, y: 0, width: 1, height: 1 } },
    ],
  });
  const url = await storage.createUploadUrl({
    key: getPhotoKey(sessionId, id),
    mimeType: 'image/jpeg',
    byteSize: CONTENT.length,
  });
  expect((await put(url, 'image/jpeg')).status).toBe(200);
  return id;
}

const hasSegmentFile = async ({ id }: Attempt, segmentId: string) =>
  (await storage.findByteSize(
    `${getSessionPrefix(id)}segments/${segmentId}`,
  )) !== null;
const hasPhotoFile = async ({ id }: Attempt, photoId: string) =>
  (await storage.findByteSize(getPhotoKey(id, photoId))) !== null;

const completeReview = ({ id }: Attempt) =>
  fetch(`${baseUrl}/sessions/${id}/complete-review`, {
    method: 'POST',
    headers: { cookie: reviewer.cookie },
  });

async function readRecord({ inviteToken }: Attempt) {
  const response = await fetch(`${baseUrl}/invites/${inviteToken}/record`, {
    headers: { cookie: reviewer.cookie },
  });
  return proctoringRecordSchema.parse(await response.json());
}

const readFiles = async (attempt: Attempt): Promise<ProctoringFiles> =>
  (await readRecord(attempt)).files;

async function change(
  { id }: Attempt,
  changes: PgUpdateSetSource<typeof proctoringSessions>,
): Promise<void> {
  await db
    .update(proctoringSessions)
    .set(changes)
    .where(eq(proctoringSessions.id, id));
}

/** 이 감독의 폴더만 지우지 못하게 한다. */
function breakStorage({ id }: Attempt) {
  const deleteFolder = storage.deleteFolder.bind(storage);
  return vi
    .spyOn(storage, 'deleteFolder')
    .mockImplementation((prefix) =>
      prefix === getSessionPrefix(id)
        ? Promise.reject(new Error('저장소가 꺼져 있음'))
        : deleteFolder(prefix),
    );
}

test('영상과 사진은 시작한 때부터 14일, 기록은 90일 보관한다', async () => {
  const created = await fetch(`${baseUrl}/sessions`, {
    method: 'POST',
    headers: { cookie: member.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'exam',
      problemId: '1003',
      inviteToken: await createInvite(db, member),
    }),
  });
  const { id } = (await created.json()) as { id: string };
  sessionIds.push(id);
  await db.insert(proctoringPhones).values({
    sessionId: id,
    accessTokenHash: randomUUID(),
    seenAt: sql`now()`,
  });
  await pretendPreparation(db, id);
  const ownCookie = created.headers.get('set-cookie')?.split(';')[0];
  const cookie = `${ownCookie}; ${member.cookie}`;
  await fetch(`${baseUrl}/sessions/${id}/start`, {
    method: 'POST',
    headers: { cookie },
  });

  const response = await fetch(`${baseUrl}/sessions/${id}/record`, {
    headers: { cookie },
  });
  const { startedAt, expiresAt, files } = proctoringRecordSchema.parse(
    await response.json(),
  );
  const countDays = (until: string) =>
    (Date.parse(until) - Date.parse(startedAt)) / 86_400_000;
  expect(countDays(expiresAt)).toBe(90);
  expect(files.status === 'kept' && countDays(files.expiresAt)).toBe(14);
});

test('14일이 지난 감독은 영상과 사진만 지우고 기록을 남긴다', async () => {
  const expired = await createAttempt();
  const kept = await createAttempt();
  const segments = await Promise.all(
    ['camera', 'screen', 'phone'].map((channel) =>
      addSegment(expired, channel),
    ),
  );
  const photoId = await addPhoto(expired);
  const keptSegment = await addSegment(kept);
  await change(expired, { filesExpireAt: sql`now() - interval '1 second'` });

  // 정리 작업이 돌기 전에도 볼 수 없다.
  expect(await readFiles(expired)).toEqual({
    status: 'deleting',
    reason: 'expired',
  });
  const video = `/segments/${segments[0].id}/video`;
  expect((await expired.send('GET', video)).status).toBe(410);

  expect(await retention.discardFiles()).toBeGreaterThanOrEqual(1);

  for (const { id } of segments) {
    expect(await hasSegmentFile(expired, id)).toBe(false);
  }
  expect(await hasPhotoFile(expired, photoId)).toBe(false);
  const record = await readRecord(expired);
  expect(record.files).toMatchObject({ status: 'deleted', reason: 'expired' });
  expect(record.segments).toHaveLength(3);

  expect(await hasSegmentFile(kept, keptSegment.id)).toBe(true);
  expect(await readFiles(kept)).toMatchObject({ status: 'kept' });
});

test('영상을 폐기하면 얼굴을 비교한 결과와 그 장면의 판단도 지우고, 다른 감독과 나머지 판단은 남긴다', async () => {
  const [discarded, kept] = [await createAttempt(), await createAttempt()];
  const range = '2026-12-26T09:00:00.000Z/2026-12-26T09:01:00.000Z';
  const addMatches = async (attempt: Attempt) => {
    const segment = await addSegment(attempt);
    const photoId = await addPhoto(attempt);
    await db
      .update(proctoringSegments)
      .set({ faceSimilarity: 0.1, faceCounts: [1] })
      .where(eq(proctoringSegments.id, segment.id));
    await db
      .update(proctoringPhotos)
      .set({
        kind: 'id-card',
        faceMatch: { facePhotoId: photoId, similarity: 0.1 },
      })
      .where(eq(proctoringPhotos.id, photoId));
    await db.insert(proctoringVerdicts).values(
      ['different-face', 'no-face'].map((type) => ({
        sessionId: attempt.id,
        flagKey: `${type}:${range}`,
        verdict: 'suspicious' as const,
      })),
    );
    // 조각 업로드가 요청한 계산이 테스트용 얼굴 비교 요약을 덮어쓰지 않도록 한다.
    await app.get(FlagSummaryService).waitForIdle();
    const scene = { startedAt: '', endedAt: '' };
    const summary = {
      lastFlag: { type: 'different-face' as const, ...scene },
      unjudgedScenes: [
        {
          type: 'different-face' as const,
          count: 1,
          totalMs: 0,
          longest: { key: '', ...scene },
        },
      ],
    };
    await db
      .insert(proctoringStatuses)
      .values({ sessionId: attempt.id, ...summary })
      .onConflictDoUpdate({
        target: proctoringStatuses.sessionId,
        set: summary,
      });
  };
  const readMatches = async ({ id }: Attempt) => {
    const [segment] = await db
      .select({
        similarity: proctoringSegments.faceSimilarity,
        counts: proctoringSegments.faceCounts,
      })
      .from(proctoringSegments)
      .where(eq(proctoringSegments.sessionId, id));
    const [photo] = await db
      .select({ faceMatch: proctoringPhotos.faceMatch })
      .from(proctoringPhotos)
      .where(eq(proctoringPhotos.sessionId, id));
    const [status] = await db
      .select({
        lastFlag: proctoringStatuses.lastFlag,
        unjudgedScenes: proctoringStatuses.unjudgedScenes,
      })
      .from(proctoringStatuses)
      .where(eq(proctoringStatuses.sessionId, id));
    const verdicts = await db
      .select({ key: proctoringVerdicts.flagKey })
      .from(proctoringVerdicts)
      .where(eq(proctoringVerdicts.sessionId, id));
    return {
      ...segment,
      hasPhotoMatch: photo.faceMatch !== null,
      hasLastFlag: status.lastFlag !== null,
      hasUnjudgedScenes: status.unjudgedScenes !== null,
      verdicts: verdicts.map(({ key }) => key.split(':')[0]).toSorted(),
    };
  };
  await addMatches(discarded);
  await addMatches(kept);
  const status = app.get(StatusService);
  const version = await status.findFactsVersion(discarded.id);

  expect((await completeReview(discarded)).status).toBe(204);

  // 폐기 전에 시작한 계산이 뒤늦게 끝나도 지운 얼굴 비교 결과가 복원되지 않는다.
  await status.saveFlags(
    discarded.id,
    version,
    [
      {
        type: 'different-face',
        startedAt: '2026-12-26T09:00:00.000Z',
        endedAt: '2026-12-26T09:01:00.000Z',
      },
    ],
    [],
  );
  expect(await readMatches(discarded)).toEqual({
    similarity: null,
    counts: [1],
    hasPhotoMatch: false,
    hasLastFlag: false,
    hasUnjudgedScenes: false,
    verdicts: ['no-face'],
  });
  expect(await readMatches(kept)).toMatchObject({
    similarity: expect.closeTo(0.1),
    hasPhotoMatch: true,
    hasLastFlag: true,
    hasUnjudgedScenes: true,
    verdicts: ['different-face', 'no-face'],
  });
});

test('담당자가 검토를 완료하면 바로 지우고, 여러 번 눌러도 처음 지운 시각이 남는다', async () => {
  const attempt = await createAttempt();
  const segment = await addSegment(attempt);
  const photoId = await addPhoto(attempt);

  const responses = await Promise.all([
    completeReview(attempt),
    completeReview(attempt),
  ]);
  expect(responses.map(({ status }) => status)).toEqual([204, 204]);

  expect(await hasSegmentFile(attempt, segment.id)).toBe(false);
  expect(await hasPhotoFile(attempt, photoId)).toBe(false);
  const files = await readFiles(attempt);
  expect(files).toMatchObject({ status: 'deleted', reason: 'reviewed' });
  expect((await completeReview(attempt)).status).toBe(204);
  expect(await readFiles(attempt)).toEqual(files);

  // 책상 확인의 결과는 남고, 사진은 볼 수 없다.
  const response = await fetch(
    `${baseUrl}/invites/${attempt.inviteToken}/photos`,
    { headers: { cookie: reviewer.cookie } },
  );
  const photos = proctoringPhotosSchema.parse(await response.json());
  expect(photos.files).toEqual(files);
  expect(photos.photos[0].check?.objects).toMatchObject([{ name: 'book' }]);
  const image = `/photos/${photoId}/image`;
  expect((await attempt.send('GET', image)).status).toBe(410);
});

test('응시자, 응시 중인 감독, 연습은 검토를 완료할 수 없다', async () => {
  const attempt = await createAttempt();
  const active = await createAttempt({ endedAt: null });
  const practice = await createAttempt({ mode: 'practice', inviteToken: null });
  const segment = await addSegment(attempt);

  // 응시자는 로그인해도 담당자가 아니다.
  expect((await attempt.send('POST', '/complete-review')).status).toBe(404);
  expect((await completeReview(active)).status).toBe(409);
  // 연습은 초대가 없어 어느 기업의 것도 아니다.
  expect((await completeReview(practice)).status).toBe(404);

  expect(await readFiles(attempt)).toMatchObject({ status: 'kept' });
  expect(await readFiles(active)).toMatchObject({ status: 'kept' });
  expect(await hasSegmentFile(attempt, segment.id)).toBe(true);
});

test('폐기한 뒤에 온 조각과 사진은 예약과 확인을 모두 410으로 거절한다', async () => {
  const attempt = await createAttempt();
  const confirmed = await addSegment(attempt);
  const unconfirmed = await uploadSegment(attempt);
  const fromPhone = await uploadSegment(attempt, 'phone');
  const photoId = await addPhoto(attempt);
  await completeReview(attempt);

  const send = async (path: string, body?: unknown) =>
    (await attempt.send('POST', path, body)).status;
  expect(await send('/segments', createSegment(attempt))).toBe(410);
  expect(await send('/phone/segments', createSegment(attempt, 'phone'))).toBe(
    410,
  );
  expect(await send('/segments', confirmed)).toBe(410);
  expect(await send(confirmed.confirmPath)).toBe(410);
  expect(await send(unconfirmed.confirmPath)).toBe(410);
  expect(await send(fromPhone.confirmPath)).toBe(410);

  const photo = { mimeType: 'image/jpeg', byteSize: CONTENT.length };
  const face = { ...photo, id: randomUUID(), kind: 'face' };
  const desk = {
    ...photo,
    id: randomUUID(),
    kind: 'desk',
    foundObjects: null,
    faceMatch: null,
  };
  expect(await send('/photos', face)).toBe(410);
  expect(await send(`/photos/${face.id}/confirm`)).toBe(410);
  expect(await send('/phone/photos', desk)).toBe(410);
  expect(await send(`/phone/photos/${photoId}/confirm`)).toBe(410);
});

test('폐기하기 전에 받은 주소로 늦게 올린 파일은 한 번 더 지운다', async () => {
  const attempt = await createAttempt();
  const segment = await uploadSegment(attempt);
  await completeReview(attempt);
  const { files: before } = await readRecord(attempt);
  // 주소는 5분 동안 살아 있다.
  expect((await put(segment.uploadUrl)).status).toBe(200);
  expect((await attempt.send('POST', segment.confirmPath)).status).toBe(410);

  // 주소가 살아 있는 동안에는 아직 마지막으로 지운 것이 아니다.
  await retention.discardFiles();
  expect(await hasSegmentFile(attempt, segment.id)).toBe(true);

  await change(attempt, {
    filesDeletedAt: sql`${proctoringSessions.filesDeletedAt} - interval '11 minutes'`,
  });
  await retention.discardFiles();
  expect(await hasSegmentFile(attempt, segment.id)).toBe(false);
  // 다시 지워도 폐기한 시각은 그대로다.
  const { files: after } = await readRecord(attempt);
  expect(
    before.status === 'deleted' &&
      after.status === 'deleted' &&
      Date.parse(before.deletedAt) - Date.parse(after.deletedAt),
  ).toBe(11 * 60 * 1000);

  const [{ filesSweptAt }] = await db
    .select({ filesSweptAt: proctoringSessions.filesSweptAt })
    .from(proctoringSessions)
    .where(eq(proctoringSessions.id, attempt.id));
  expect(filesSweptAt).not.toBeNull();
});

test.each(['reserve', 'confirm'] as const)(
  '폐기를 시작하는 중에 온 %s 요청은 기다렸다가 거절한다',
  async (step) => {
    const attempt = await createAttempt();
    const segment =
      step === 'confirm'
        ? await uploadSegment(attempt)
        : { ...createSegment(attempt), confirmPath: '' };
    let response: Promise<Response> | undefined;

    await db.transaction(async (tx) => {
      await tx
        .update(proctoringSessions)
        .set({ filesDiscardReason: 'reviewed' })
        .where(eq(proctoringSessions.id, attempt.id));
      response =
        step === 'confirm'
          ? attempt.send('POST', segment.confirmPath)
          : attempt.send('POST', '/segments', segment);
      const first = await Promise.race([
        response,
        setTimeout(WAIT_MS, 'waiting'),
      ]);
      expect(first).toBe('waiting');
    });

    expect((await response)?.status).toBe(410);
    const received = await db
      .select({ uploadedAt: proctoringSegments.uploadedAt })
      .from(proctoringSegments)
      .where(eq(proctoringSegments.id, segment.id));
    expect(received).toEqual(step === 'confirm' ? [{ uploadedAt: null }] : []);
  },
);

test('조각을 받는 중에 폐기하면, 다 받은 다음에 지워 파일이 남지 않는다', async () => {
  const attempt = await createAttempt();
  const segment = await uploadSegment(attempt);
  let response: Promise<Response> | undefined;

  await db.transaction(async (tx) => {
    // 조각을 확인하는 요청이 감독의 행을 잠그고 있다.
    await tx
      .select({ id: proctoringSessions.id })
      .from(proctoringSessions)
      .where(eq(proctoringSessions.id, attempt.id))
      .for('share');
    response = completeReview(attempt);
    const first = await Promise.race([
      response,
      setTimeout(WAIT_MS, 'waiting'),
    ]);
    expect(first).toBe('waiting');
    // 다른 조각은 폐기를 시작하기 전까지 함께 받는다.
    expect(await hasSegmentFile(attempt, segment.id)).toBe(true);
    await tx
      .update(proctoringSegments)
      .set({ uploadedAt: sql`now()` })
      .where(eq(proctoringSegments.id, segment.id));
  });

  expect((await response)?.status).toBe(204);
  expect(await hasSegmentFile(attempt, segment.id)).toBe(false);
  // 폐기하기 전에 받은 조각은 기록에 남는다.
  expect((await readRecord(attempt)).segments).toMatchObject([
    { id: segment.id },
  ]);
});

test('검토를 완료했지만 파일을 지우지 못하면, 업로드와 재생은 막고 정리 작업이 다시 지운다', async () => {
  const attempt = await createAttempt();
  const segment = await addSegment(attempt);
  breakStorage(attempt);

  expect((await completeReview(attempt)).status).toBe(500);

  expect(await readFiles(attempt)).toEqual({
    status: 'deleting',
    reason: 'reviewed',
  });
  const video = `/segments/${segment.id}/video`;
  expect((await attempt.send('GET', video)).status).toBe(410);
  const next = await attempt.send('POST', '/segments', createSegment(attempt));
  expect(next.status).toBe(410);
  await expect(retention.discardFiles()).rejects.toThrow('일부 지우지 못했');
  expect(await readFiles(attempt)).toMatchObject({ status: 'deleting' });

  vi.restoreAllMocks();
  await retention.discardFiles();
  expect(await hasSegmentFile(attempt, segment.id)).toBe(false);
  expect(await readFiles(attempt)).toMatchObject({
    status: 'deleted',
    reason: 'reviewed',
  });
});

test('한 감독의 파일을 지우지 못해도 다른 감독은 폐기한다', async () => {
  const past = { filesExpireAt: sql`now() - interval '1 second'` };
  const broken = await createAttempt();
  const other = await createAttempt();
  const segment = await addSegment(other);
  await change(broken, past);
  await change(other, past);
  breakStorage(broken);

  await expect(retention.discardFiles()).rejects.toThrow('일부 지우지 못했');

  expect(await readFiles(broken)).toMatchObject({ status: 'deleting' });
  expect(await readFiles(other)).toMatchObject({ status: 'deleted' });
  expect(await hasSegmentFile(other, segment.id)).toBe(false);
});

test('검토를 완료하면 같은 초대의 앞선 응시와 준비만 한 감독의 파일까지 지운다', async () => {
  const latest = await createAttempt();
  const { inviteToken } = latest;
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
  const earlier = await createAttempt({ inviteToken, startedAt: ago(120) });
  const left = await createAttempt({
    inviteToken,
    startedAt: ago(90),
    endedAt: null,
  });
  const prepared = await createAttempt({
    inviteToken,
    startedAt: null,
    endedAt: null,
    filesExpireAt: null,
    createdAt: ago(100),
  });
  const next = await createAttempt({
    inviteToken,
    startedAt: null,
    endedAt: null,
    filesExpireAt: null,
  });
  const other = await createAttempt({ startedAt: ago(120) });
  const segment = await addSegment(latest);
  const segments = [segment, await addSegment(earlier)];
  const photoIds = new Map<Attempt, string>();
  for (const attempt of [left, prepared, next, other]) {
    photoIds.set(attempt, await addPhoto(attempt));
  }
  expect((await readRecord(latest)).earlierAttemptCount).toBe(2);

  expect((await completeReview(latest)).status).toBe(204);

  expect(await hasSegmentFile(latest, segments[0].id)).toBe(false);
  expect(await hasSegmentFile(earlier, segments[1].id)).toBe(false);
  const remaining = [];
  for (const [attempt, photoId] of photoIds) {
    if (await hasPhotoFile(attempt, photoId)) {
      remaining.push(attempt);
    }
  }
  // 마지막 응시보다 나중에 준비한 것과 다른 초대는 건드리지 않는다.
  expect(remaining).toEqual([next, other]);
  const discarded = await db
    .select({ reason: proctoringSessions.filesDiscardReason })
    .from(proctoringSessions)
    .where(inArray(proctoringSessions.id, [latest.id, earlier.id, left.id]));
  expect(discarded.map(({ reason }) => reason)).toEqual(
    Array(3).fill('reviewed'),
  );
  expect((await prepared.send('GET', '')).status).toBe(404);
  expect((await readRecord(latest)).earlierAttemptCount).toBe(0);
});

test('끝내지 않은 응시는 조각과 휴대폰의 마지막 소식에서 30분이 지나야 검토를 완료할 수 있다', async () => {
  const attempt = await createAttempt({
    endedAt: null,
    startedAt: new Date(Date.now() - 60 * 60_000),
  });
  const { id } = await addSegment(attempt);
  const setTimes = async (uploadedMinutes: number, seenMinutes: number) => {
    await db
      .update(proctoringSegments)
      .set({
        uploadedAt: sql`now() - make_interval(mins => ${uploadedMinutes})`,
      })
      .where(eq(proctoringSegments.id, id));
    await db
      .update(proctoringPhones)
      .set({ seenAt: sql`now() - make_interval(mins => ${seenMinutes})` })
      .where(eq(proctoringPhones.sessionId, attempt.id));
  };

  for (const [uploaded, seen] of [
    [29, 50],
    [50, 29],
  ]) {
    await setTimes(uploaded, seen);
    expect((await readRecord(attempt)).isInProgress).toBe(true);
    expect((await completeReview(attempt)).status).toBe(409);
    expect(await hasSegmentFile(attempt, id)).toBe(true);
  }

  await setTimes(31, 31);
  expect(await readRecord(attempt)).toMatchObject({
    endedAt: null,
    isInProgress: false,
  });
  expect((await completeReview(attempt)).status).toBe(204);
  expect(await hasSegmentFile(attempt, id)).toBe(false);
  // 돌아와도 더 받지 않는다.
  const next = await attempt.send('POST', '/segments', createSegment(attempt));
  expect(next.status).toBe(410);
});

test('앞선 응시는 조금 전까지 소식이 있었어도 함께 폐기하고, 새로 시작한 응시는 남긴다', async () => {
  const minutesAgo = (minutes: number) =>
    new Date(Date.now() - minutes * 60_000);
  const reviewed = await createAttempt({ startedAt: minutesAgo(3) });
  const { inviteToken } = reviewed;
  const earlier = await createAttempt({
    inviteToken,
    startedAt: minutesAgo(5),
    endedAt: null,
  });
  // 담당자가 화면을 열어 둔 사이에 새로 시작했다.
  const newer = await createAttempt({
    inviteToken,
    startedAt: minutesAgo(1),
    endedAt: null,
  });
  const earlierSegment = await addSegment(earlier);
  const newerSegment = await addSegment(newer);

  expect((await completeReview(reviewed)).status).toBe(204);

  expect(await hasSegmentFile(earlier, earlierSegment.id)).toBe(false);
  const late = await earlier.send('POST', '/segments', createSegment(earlier));
  expect(late.status).toBe(410);
  expect(await hasSegmentFile(newer, newerSegment.id)).toBe(true);
  expect(await readFiles(newer)).toMatchObject({ status: 'kept' });
  const next = await newer.send('POST', '/segments', createSegment(newer));
  expect(next.status).toBe(200);
});

test('기간이 지나 폐기하던 감독의 검토를 완료해도 폐기한 이유를 바꾸지 않는다', async () => {
  const attempt = await createAttempt({ filesDiscardReason: 'expired' });
  const segment = randomUUID();
  const url = await storage.createUploadUrl({
    key: `${getSessionPrefix(attempt.id)}segments/${segment}`,
    mimeType: 'video/webm',
    byteSize: CONTENT.length,
  });
  await put(url);

  expect((await completeReview(attempt)).status).toBe(204);

  expect(await hasSegmentFile(attempt, segment)).toBe(false);
  expect(await readFiles(attempt)).toMatchObject({
    status: 'deleted',
    reason: 'expired',
  });
});

test('준비를 취소한 뒤에 늦게 올라온 파일도 지운다', async () => {
  const attempt = await createAttempt({
    startedAt: null,
    endedAt: null,
    filesExpireAt: null,
  });
  await addPhoto(attempt);
  const lateId = randomUUID();
  const url = await storage.createUploadUrl({
    key: getPhotoKey(attempt.id, lateId),
    mimeType: 'image/jpeg',
    byteSize: CONTENT.length,
  });
  const deleteExpired = () =>
    app.get(ProctoringService).deleteExpiredSessions();
  const countSessions = () =>
    db.$count(proctoringSessions, eq(proctoringSessions.id, attempt.id));

  expect((await attempt.send('DELETE', '/preparation')).status).toBe(204);

  // 기록은 바로 지우고, 늦게 온 파일을 찾을 행만 잠시 남긴다. 누구도 볼 수 없다.
  expect((await attempt.send('GET', '')).status).toBe(404);
  expect(
    await db.$count(
      proctoringPhotos,
      eq(proctoringPhotos.sessionId, attempt.id),
    ),
  ).toBe(0);
  expect((await put(url, 'image/jpeg')).status).toBe(200);
  await deleteExpired();
  expect(await countSessions()).toBe(1);

  expect(await hasPhotoFile(attempt, lateId)).toBe(false);
  // 주소가 살아 있는 동안 다시 올라와도, 더 올 수 없게 된 다음에 한 번 더 지운다.
  expect((await put(url, 'image/jpeg')).status).toBe(200);
  await change(attempt, { expiresAt: sql`now() - interval '11 minutes'` });
  await deleteExpired();
  expect(await hasPhotoFile(attempt, lateId)).toBe(false);
  expect(await countSessions()).toBe(0);
});
