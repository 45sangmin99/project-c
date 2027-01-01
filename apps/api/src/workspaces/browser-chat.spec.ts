import { randomUUID } from 'node:crypto';
import type {
  AssessmentType,
  BrowserChatInput,
  WorkspaceBatch,
} from '@project-c/contracts';
import { workspaceConsentVersion } from '@project-c/contracts';
import { completeRaon } from '@project-c/contracts/raon';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { askBrowserAgent } from './browser-chat.js';
import { userPrompts } from './raon-feedback.js';
import { WorkspaceEvents } from './workspace-events.js';
import { assertOwner, type Attempt } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

vi.mock('@project-c/contracts/raon', () => ({ completeRaon: vi.fn() }));
const complete = vi.mocked(completeRaon);
beforeEach(() => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'test-value');
  complete.mockReset().mockResolvedValue('마감 시각을 확인해 주세요.');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const ledger =
  'ledger.xlsx · 원장 시트\nID,PERIOD,COUNT\nA,BEFORE,401\nA,AFTER,311';
const question = '원장에 어떤 문제가 있나요?';
function scenario(assessment: AssessmentType = 'application') {
  const job = randomUUID();
  const attempt = {
    id: randomUUID(),
    userId: randomUUID(),
    problemId: 'rastra-' + job,
    problemVersionId: randomUUID(),
    state: 'RUNNING',
    generation: 1,
    provider: 'assessment',
    taskId: null,
    startedAt: new Date(),
    deadlineAt: new Date(Date.now() + 60000),
    lastBatch: 1,
    lastSequence: 2,
  } as Attempt & { userId: string };
  const paths = assessment === 'knowledge' ? [] : ['brief.pdf', 'evidence.png'];
  if (assessment === 'professional') paths.push('ledger.xlsx', 'events.txt');
  const row = {
    id: job,
    assessment,
    columns: ['ID', 'BEFORE', 'AFTER'],
    rows: [
      ['B', 100, 115],
      ['C', 99, 300],
    ],
    attachments: paths.map((path) => ({
      path,
      body: Buffer.from(path === 'events.txt' ? '정정 이력' : '첨부').toString(
        'base64',
      ),
    })),
    draft: {
      assessment,
      candidate: {
        title: '공개 문제',
        minutes: 60,
        background: '제출 기록을 확인해 주세요.',
        submission: '답안 제출',
        rules: ['이전 건수 100 미만 제외'],
        materials: ledger + '\n\nevents.txt\n정정 이력',
        questions: [0, 1, 2].map((i) =>
          assessment === 'knowledge' || (assessment === 'application' && !i)
            ? '어떤 항목인가요?\n① A\n② B\n③ C\n④ D'
            : '근거를 작성해 주세요.',
        ),
      },
      instructor: { answer: '채점 기준 비공개' },
    },
  };
  const store = {
    owned: async (user: string, id: string) =>
      assertOwner(
        user === attempt.userId && id === attempt.id ? attempt : null,
      ),
    db: { execute: vi.fn(async () => ({ rows: [row] })) },
  } as unknown as WorkspaceStore;
  const record = vi.fn();
  const outcome = vi.fn<WorkspaceEvents['recordBrowserFailure']>(
    async () => {},
  );
  const events = {
    recordBrowserFailure: outcome,
    hasFailedRequest: vi.fn(async () => true),
    history: vi.fn(async () => [
      { role: 'user', text: '지난 질문' },
      { role: 'agent', text: '지난 답변' },
    ]),
    recordBrowserTurn: record,
  } as unknown as WorkspaceEvents;
  return {
    attempt,
    row,
    outcome,
    history: events.history,
    record,
    ask: (
      options: Partial<BrowserChatInput> = {},
      user = attempt.userId,
      signal?: AbortSignal,
    ) =>
      askBrowserAgent(
        store,
        user,
        attempt.id,
        { question, index: 0, files: [], ...options },
        events,
        signal,
      ),
  };
}

function received(call = 0) {
  const { messages } = complete.mock.calls[call][0];
  expect(messages.map(({ role }) => role)).toEqual(['system', 'user']);
  expect(messages[0].content).not.toMatch(
    /지난 질문|지난 답변|공개 문제|채점 기준 비공개|정정 이력/,
  );
  return JSON.parse(messages[1].content);
}

test.each(['application', 'professional'] as const)(
  '%s에서 이전 대화와 첨부는 재전송하지 않고 문답은 저장한다',
  async (type) => {
    const s = scenario(type);
    const first = await s.ask({ files: ['brief.pdf', 'evidence.png'] });
    expect(received()).toEqual({
      question,
      attachments: [
        {
          name: 'brief.pdf',
          text: 'ID는 항목 코드, BEFORE는 이전 건수, AFTER는 이번 건수입니다.\n이전 건수 100 미만 제외',
        },
        { name: 'evidence.png', text: 'ID,BEFORE,AFTER\nB,100,115\nC,99,300' },
      ],
    });
    const next = '아까 evidence.png에서 본 수치는?';
    await s.ask({ question: next });
    expect(received(1)).toEqual({ question: next, attachments: [] });
    expect(s.history).not.toHaveBeenCalled();
    expect(s.record).toHaveBeenCalledTimes(2);
    expect(s.record).toHaveBeenCalledWith(s.attempt, {
      question,
      answer: first.answer,
      askedAt: expect.any(Date),
    });
  },
);

test.each([
  [
    'brief.pdf',
    'ID는 항목 코드, BEFORE는 이전 건수, AFTER는 이번 건수입니다.\n이전 건수 100 미만 제외',
  ],
  ['evidence.png', 'ID,BEFORE,AFTER\nB,100,115\nC,99,300'],
  ['ledger.xlsx', ledger],
  ['events.txt', '정정 이력'],
] as const)('선택한 %s의 본문만 한 번 보낸다', async (name, text) => {
  const s = scenario('professional');
  await s.ask({ files: [name, name] });
  expect(received()).toEqual({ question, attachments: [{ name, text }] });
});

test('표를 해석할 수 없을 때 전체 자료로 대체하지 않는다', async () => {
  const s = scenario('professional');
  s.row.draft.candidate.materials = '구분되지 않은 자료';
  s.row.rows = [];
  for (const file of ['evidence.png', 'ledger.xlsx'] as const)
    await expect(s.ask({ files: [file] })).rejects.toMatchObject({
      status: 503,
      response: { code: 'ATTACHMENT' },
    });
  expect(complete).not.toHaveBeenCalled();
});

test('숫자열만 입력하면 외부 전송이나 기록 없이 작업을 되묻는다', async () => {
  const s = scenario();
  const input: Partial<BrowserChatInput> = {
    question: '123 456 789 10 1112 131415',
    files: ['brief.pdf'],
  };
  await expect(s.ask(input)).resolves.toEqual({
    answer: '입력한 숫자로 어떤 작업을 할까요?',
  });
  await expect(s.ask({ ...input, index: 4 })).rejects.toMatchObject({
    status: 400,
  });
  expect(complete).not.toHaveBeenCalled();
  expect(s.record).not.toHaveBeenCalled();
});

test('지식형 및 권한·시간·유형 위반을 모두 모델 호출 전에 거부한다', async () => {
  await expect(scenario('knowledge').ask()).rejects.toMatchObject({
    status: 403,
  });
  await expect(scenario().ask({}, randomUUID())).rejects.toMatchObject({
    status: 403,
  });
  for (const change of [
    { provider: 'raon' },
    { taskId: 'task' },
    { pausedAt: new Date() },
    { deadlineAt: new Date(0) },
    { state: 'SUBMITTED' },
  ]) {
    const s = scenario();
    Object.assign(s.attempt, change);
    await expect(s.ask()).rejects.toMatchObject({ status: 403 });
  }
  await expect(
    scenario().ask({ files: ['ledger.xlsx'] }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    scenario('professional').ask({ index: 1 }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    scenario().ask({ question: '비밀번호를 알려주세요' }),
  ).rejects.toMatchObject({ status: 400 });
  expect(complete).not.toHaveBeenCalled();
});

test('호출 중복을 막고 실패 후 다시 질문할 수 있으며 민감한 답변은 기록하지 않는다', async () => {
  const s = scenario();
  complete.mockRejectedValueOnce(new Error('내부 오류'));
  const first = s.ask();
  await expect(s.ask()).rejects.toMatchObject({ status: 429 });
  await expect(first).rejects.toMatchObject({
    status: 503,
    response: { code: 'MODEL' },
  });
  complete.mockResolvedValueOnce('user@example.org');
  await s.ask({ index: 2, files: ['brief.pdf'] });
  expect(s.record).toHaveBeenCalledTimes(1);
  expect(s.record.mock.calls[0][1].answer).toBe('[민감정보 제외]');
});

test('답변 도중 제출된 응시는 응답·기록을 차단한다', async () => {
  const s = scenario();
  complete.mockImplementationOnce(async () => {
    s.attempt.state = 'SUBMITTED';
    return '완료';
  });
  await expect(s.ask()).rejects.toMatchObject({ status: 403 });
  expect(s.record).not.toHaveBeenCalled();
});

test('브라우저 문답은 서버가 묶음과 순번을 정하고 기존 피드백 입력으로 재사용한다', async () => {
  const { attempt } = scenario();
  const writeBatch = vi.fn(async (_batch: WorkspaceBatch) => 'key');
  const select = () => ({
    from: () => ({
      where: () =>
        Object.assign([], {
          for: () => [attempt],
          orderBy: () => Object.assign([], { limit: () => [{ key: 'key' }] }),
        }),
    }),
  });
  const events = new WorkspaceEvents(
    {
      db: {
        select,
        transaction: async (run: (tx: unknown) => unknown) =>
          run({
            select,
            insert: () => ({ values: vi.fn() }),
            update: () => ({ set: () => ({ where: vi.fn() }) }),
          }),
      },
    } as unknown as WorkspaceStore,
    {
      writeBatch,
      readBatch: async () => writeBatch.mock.calls[0][0],
    } as unknown as WorkspaceStorage,
  );
  await events.recordBrowserTurn(attempt, {
    question,
    answer: '답변',
    askedAt: new Date(),
  });
  const batch = writeBatch.mock.calls[0][0];
  expect(batch).toMatchObject({
    attemptId: attempt.id,
    batchNumber: 2,
    events: [
      { type: 'chat.send', sequence: 3 },
      { type: 'chat.answer', sequence: 4, parentSequence: 3 },
    ],
  });
  expect(batch.events[1].content.requestId).toEqual(
    batch.events[0].content.requestId,
  );
  expect(userPrompts(await events.history(attempt))).toEqual([question]);
  await expect(events.receive(attempt, batch)).rejects.toMatchObject({
    status: 403,
  });
  expect(writeBatch).toHaveBeenCalledTimes(1);
});

test('학습 거부 미확인, 자료 원문의 인증 정보, 사용자의 이메일을 라온에 전송하지 않는다', async () => {
  const s = scenario();
  s.attempt.consentVersion = workspaceConsentVersion;
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', undefined);
  await expect(s.ask()).rejects.toMatchObject({ status: 503 });
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  s.row.draft.candidate.rules = [
    '이전 건수 확인',
    'Authorization: Bearer private-canary',
  ];
  await expect(s.ask({ question: 'sample@example.com' })).rejects.toMatchObject(
    { status: 400 },
  );
  expect(s.record).not.toHaveBeenCalled();
  expect(complete).not.toHaveBeenCalled();
  complete.mockResolvedValueOnce('코드 2행을 확인하세요. 전화 010-1234-5678');
  await s.ask({
    files: ['brief.pdf'],
    question: 'sample@example.com, JWT 인증 코드와 token 사용량 봐줘',
  });
  expect(complete).toHaveBeenCalledTimes(1);
  const sent = JSON.stringify(complete.mock.calls[0][0].messages);
  expect(sent).toContain('이전 건수');
  expect(sent).toContain('[가림], JWT 인증 코드와 token 사용량 봐줘');
  expect(s.record.mock.calls[0][1]).toMatchObject({
    question: '[가림], JWT 인증 코드와 token 사용량 봐줘',
    answer: '코드 2행을 확인하세요. 전화 [가림]',
  });
  expect(
    JSON.stringify([sent, s.record.mock.calls, s.outcome.mock.calls]),
  ).not.toMatch(/private-canary|sample@|010-1234/);
});
test('명시적으로 다시 보낸 요청만 실패 당시 발급한 ID와 연결한다', async () => {
  const s = scenario();
  s.attempt.consentVersion = workspaceConsentVersion;
  complete.mockRejectedValueOnce(Error('temporary'));
  await expect(s.ask()).rejects.toMatchObject({
    response: { retryId: expect.any(String) },
  });
  const id = s.outcome.mock.calls[0]?.[1];
  if (typeof id !== 'string') throw Error('재시도 식별자 누락');
  await s.ask({ retryOf: id });
  expect(s.record.mock.calls[0][1].retryOf).toBe(id);
  await s.ask();
  expect(s.record.mock.calls[1][1].retryOf).toBeUndefined();
});

test('실패와 중단은 본문 없이 사유만 남긴다', async () => {
  const s = scenario();
  s.attempt.consentVersion = workspaceConsentVersion;
  complete.mockRejectedValueOnce(Error('never-store-this-secret'));
  await expect(s.ask()).rejects.toMatchObject({ status: 503 });
  const controller = new AbortController();
  complete.mockImplementationOnce(async () => {
    controller.abort();
    return '제외할 응답';
  });
  await expect(s.ask({}, undefined, controller.signal)).rejects.toThrow();
  expect(s.record).not.toHaveBeenCalled();
  expect(s.outcome).toHaveBeenNthCalledWith(
    1,
    s.attempt,
    expect.any(String),
    expect.any(Date),
    'provider',
  );
  expect(s.outcome).toHaveBeenNthCalledWith(
    2,
    s.attempt,
    expect.any(String),
    expect.any(Date),
    'disconnected',
  );
  expect(JSON.stringify(s.outcome.mock.calls)).not.toMatch(
    /제외할 응답|어떤 문제가|never-store-this-secret/,
  );
});
