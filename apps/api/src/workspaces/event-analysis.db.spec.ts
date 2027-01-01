import { randomUUID } from 'node:crypto';
import { NoSuchKey } from '@aws-sdk/client-s3';
import {
  practiceMaterial,
  workspaceConsentVersion,
  writtenResult,
} from '@project-c/contracts';
import {
  problemVersions,
  workspaceGuests,
  workspaces as w,
  writtenReviews,
} from '@project-c/database';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { imageMaterial } from '../catalog/material-bundle.js';
import {
  createSeparateTables,
  type SeparateTables,
} from '../proctoring/separate-tables.fixture.js';
import { EventAnalysis } from './event-analysis.js';
import { WorkspaceAnalysisService } from './workspace-analysis.service.js';
import { WorkspaceConfig } from './workspace-config.js';
import { WorkspaceEvents } from './workspace-events.js';
import { required } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import { WorkspaceStore } from './workspace-store.js';

let tables: SeparateTables;
beforeAll(async () => {
  tables = await createSeparateTables();
}, 30000);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => {
  await tables.db.$client.end();
  await tables.drop();
});

const grade = {
  scores: { 기술: 81, 의도: 72, 인지: 95 },
  feedback: { 기술: '테스트', 의도: '이유', 인지: '분기' },
  summary: '설명이 구체적이에요.',
  next: '다음에는 경곗값을 확인하세요.',
};
const input = { answer: '남은 수량이 있으면 하나 줄입니다.' };
function response(content = JSON.stringify(grade)) {
  const stream = { choices: [{ delta: { content }, finish_reason: 'stop' }] };
  return new Response('data: ' + JSON.stringify(stream) + '\n\ndata: [DONE]\n');
}

async function setup(problemId = 'game-ops', problemVersionId?: string) {
  const { db } = tables;
  vi.stubEnv('WORKSPACE_RUNTIME', 'kubernetes');
  vi.stubEnv('WORKSPACE_RUNTIME_ID', randomUUID());
  vi.stubEnv('WORKSPACE_ROLE', 'api');
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'test-only');
  vi.stubEnv('GUEST_TRIAL_ENABLED', 'false');
  const fetcher = vi.fn<typeof fetch>(async () => response());
  vi.stubGlobal('fetch', fetcher);
  const config = new WorkspaceConfig();
  const store = new WorkspaceStore(db, config);
  const storage = {
    manifest: async () => ({ files: [{ path: 'index.ts', size: 18 }] }),
    open: async () => ({ path: 'index.ts', text: 'if (n > 0) n--;' }),
    get: async () => {
      throw new NoSuchKey({ message: 'missing', $metadata: {} });
    },
  } as unknown as WorkspaceStorage;
  function replica() {
    const analysis = new WorkspaceAnalysisService(
      store,
      storage,
      new WorkspaceEvents(store, storage),
    );
    return { analysis, trial: new EventAnalysis(config, store, analysis) };
  }
  const [owner] = await db
    .insert(workspaceGuests)
    .values({ browserHash: randomUUID(), requestKey: randomUUID() })
    .returning({ guestId: workspaceGuests.id });
  const now = new Date();
  const submitted = {
    problemId,
    problemVersionId,
    runtime: config.runtime,
    runtimeId: config.runtimeId,
    consentAt: now,
    consentVersion: workspaceConsentVersion,
    training: false,
    state: 'SUBMITTED' as const,
    provider: 'pi',
    submissionRef: 'manifest',
    durationSeconds: 3600,
    submissionLimit: 1024,
    materialsKey: 'materials',
    endedAt: new Date(Date.now() - 1200000),
    cleanedAt: now,
  };
  const [a] = await db
    .insert(w)
    .values({
      ...submitted,
      ...owner,
      submissionId: randomUUID(),
      reviewSeenAt: submitted.endedAt,
      retentionHours: 5,
      trialExpiresAt: new Date(Date.now() + 3600000),
    })
    .returning();
  const { id } = a;
  const current = () => store.owned(owner, id);
  const update = (values: Partial<typeof a>) =>
    db.update(w).set(values).where(eq(w.id, id));
  return {
    ...replica(),
    replica,
    db,
    owner,
    id,
    current,
    update,
    submitted,
    fetcher,
  };
}

test('회수한 제출을 한 번만 분석하고 결과와 질문을 본인에게만 제공한다', async () => {
  const {
    trial,
    replica,
    analysis,
    db,
    id,
    owner,
    submitted,
    current,
    fetcher,
  } = await setup();
  const other = { guestId: randomUUID() };
  await expect(trial.written(other, id, input)).rejects.toMatchObject({
    status: 403,
  });
  await expect(analysis.written(randomUUID(), id)).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    trial.written(owner, id, { answer: 'password=secret' }),
  ).rejects.toThrow();
  const next = replica().trial;
  const [first, duplicate] = await Promise.all([
    trial.written(owner, id, input),
    next.written(owner, id, { answer: '수량을 검증합니다.' }),
  ]);
  expect(first).toMatchObject({ state: 'written' });
  expect(first).toEqual(duplicate);
  expect(await next.written(owner, id)).toEqual(first);
  expect((await current()).trialExpiresAt).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  await Promise.all([trial.tick(), next.tick()]);
  const result = writtenResult.parse(await next.written(owner, id, input));
  expect(result).toMatchObject({
    state: 'complete',
    grade,
    rounds: [{ attemptId: id }],
  });
  expect(result).not.toHaveProperty('ranking');
  const reviewed = await current();
  expect(reviewed).toMatchObject({
    analysisInput: null,
    analysisLeaseUntil: null,
    analysisRemaining: 2,
    analysisError: null,
  });
  expect(
    required(reviewed.trialExpiresAt).getTime() -
      required(reviewed.trialReviewedAt).getTime(),
  ).toBe(5 * 3600000);
  const replay = await analysis.replay(owner, id, true);
  expect(first).toMatchObject({ input: { answer: replay.answer } });
  expect(replay.notes).toEqual([]);
  expect(String(fetcher.mock.calls[0][1]?.body)).toContain('n--');
  expect(String(fetcher.mock.calls[0][1]?.body)).toContain(replay.answer);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await expect(trial.written(other, id)).rejects.toMatchObject({ status: 403 });
  await expect(analysis.replay(other, id)).rejects.toMatchObject({
    status: 403,
  });
  await expect(analysis.activity(other, id, 0)).rejects.toMatchObject({
    status: 403,
  });
  const question = { explore: true, question: '무엇을 보완할까요?' } as const;
  await expect(trial.chat(other, id, question)).rejects.toMatchObject({
    status: 403,
  });
  fetcher.mockImplementationOnce(async () => {
    await expect(next.chat(owner, id, question)).rejects.toMatchObject({
      status: 429,
    });
    return response('경곗값을 확인하세요.');
  });
  expect(await trial.chat(owner, id, question)).toEqual({
    action: 'answer',
    base: 0,
    round: 0,
    reply: '경곗값을 확인하세요.',
  });
  for (let i = 0; i < 4; i++) {
    fetcher.mockResolvedValueOnce(response('입력값을 검증하세요.'));
    expect(await next.chat(owner, id, question)).toMatchObject({
      reply: '입력값을 검증하세요.',
    });
  }
  expect((await current()).trialExpiresAt).toEqual(reviewed.trialExpiresAt);

  const userId = randomUUID();
  const [member] = await db
    .insert(w)
    .values({ ...submitted, userId, submissionId: randomUUID() })
    .returning();
  await db.insert(writtenReviews).values({
    attemptId: member.id,
    file: 'index.ts',
    ...input,
    report: { ...grade, scores: { 기술: 20, 의도: 20, 인지: 20 } },
  });
  expect(await analysis.bestRanks(userId)).toEqual({
    [submitted.problemId]: { participants: 1, rank: 1 },
  });
  expect(await analysis.written(userId, member.id)).toMatchObject({
    state: 'complete',
    ranking: undefined,
    rounds: [{ attemptId: member.id }],
  });
  expect(await trial.written(owner, id)).toEqual(result);
});

test('실패한 답안을 기한 안에 다시 열어 같은 제출로 재시도한다', async () => {
  const { trial, replica, id, owner, fetcher, current } = await setup();
  const original = (await current()).trialExpiresAt;
  await trial.written(owner, id, input);
  fetcher.mockRejectedValueOnce(new Error('private provider details'));
  await trial.tick();
  const failure = await current();
  expect(failure.analysisError).toContain('다시');
  expect(failure.analysisError).not.toContain('private');
  expect(failure.trialExpiresAt).toEqual(original);
  expect(await replica().trial.written(owner, id)).toMatchObject({ input });
  await trial.tick();
  expect(fetcher).toHaveBeenCalledTimes(1);
  await trial.written(owner, id, input);
  await replica().trial.tick();
  expect(await trial.written(owner, id)).toMatchObject({
    state: 'complete',
    grade,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('작업자 중단 시 자동 재실행은 멈추되 사용자는 다시 분석을 요청할 수 있다', async () => {
  const { trial, replica, id, owner, fetcher, update, current } = await setup();
  await trial.written(owner, id, input);
  // 마지막 호출의 결과를 저장하기 전에 작업자가 종료된 상태다.
  await update({ analysisRemaining: 0, analysisLeaseUntil: new Date(0) });
  const restarted = replica().trial;
  await restarted.tick();
  expect((await current()).analysisError).toContain('다시');
  expect(fetcher).not.toHaveBeenCalled();
  await restarted.written(owner, id, input);
  await restarted.tick();
  expect(await restarted.written(owner, id)).toMatchObject({
    state: 'complete',
    grade,
  });
});

test('필수 링크를 검증하고 작업 중단 뒤 새 작업자가 같은 제출을 복구한다', async () => {
  const material = required(practiceMaterial('toss-scheduling', 2));
  const { brief } = material;
  const [version] = await tables.db
    .insert(problemVersions)
    .values({
      problemId: material.id,
      number: material.number,
      title: brief.title,
      job: brief.job,
      client: brief.client,
      request: brief.request,
      rights: 'serve',
      rightsBasis: '테스트',
      checkedAt: new Date(),
      audience: '디자이너용',
      state: 'PUBLISHED',
      durationSeconds: 3600,
      details: {
        origin: 'sphinx-brief',
        briefHash: imageMaterial(material).sha256,
      },
      publishedAt: new Date(),
    })
    .returning();
  const { trial, replica, id, owner, fetcher, current, update } = await setup(
    material.id,
    version.id,
  );
  const answers = ['외근 시간', '후보 선택', '참석 가능성'];
  await expect(
    trial.written(owner, id, { design: { answers } }),
  ).rejects.toMatchObject({ status: 400 });
  expect((await current()).analysisInput).toBeNull();
  const design = { answers, url: 'https://www.figma.com/design/example' };
  await trial.written(owner, id, { design });
  await update({ analysisRemaining: 2, analysisLeaseUntil: new Date(0) });
  const restarted = replica().trial;
  await restarted.tick();
  expect(await restarted.written(owner, id)).toMatchObject({
    state: 'complete',
    design,
    grade,
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0][1]?.body)).not.toContain(design.url);
});

test('만료 후 새 분석을 받지 않고, 분석 중 삭제한 결과는 저장하지 않는다', async () => {
  const { trial, id, owner, fetcher, db, update } = await setup();
  await update({ trialExpiresAt: new Date(0) });
  await expect(trial.written(owner, id, input)).rejects.toMatchObject({
    status: 403,
  });
  await update({ trialExpiresAt: new Date(Date.now() + 60000) });
  await trial.written(owner, id, input);
  fetcher.mockImplementationOnce(async () => {
    await update({ trialRevokedAt: new Date() });
    return response();
  });
  await trial.tick();
  await expect(trial.written(owner, id)).rejects.toMatchObject({ status: 403 });
  expect(
    await db
      .select()
      .from(writtenReviews)
      .where(eq(writtenReviews.attemptId, id)),
  ).toEqual([]);
});
