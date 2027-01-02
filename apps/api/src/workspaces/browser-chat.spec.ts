import { randomUUID } from 'node:crypto';
import type {
  AssessmentType,
  BrowserChatInput,
  WorkspaceBatch,
} from '@project-c/contracts';
import { workspaceConsentVersion } from '@project-c/contracts';
import { completeRaon } from '@project-c/contracts/raon';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { countAttachmentTokens } from './attachment-tokens.js';
import type { Transaction } from './workspace-store.js';
import { askBrowserAgent, readBrowserAssistant } from './browser-chat.js';
import { userPrompts } from './raon-feedback.js';
import { WorkspaceEvents } from './workspace-events.js';
import { assertOwner, type Attempt } from './workspace-policy.js';
import type { WorkspaceStorage } from './workspace-storage.js';
import type { WorkspaceStore } from './workspace-store.js';

vi.mock('@project-c/contracts/raon', () => ({ completeRaon: vi.fn() }));
vi.mock('./attachment-tokens.js', () => ({
  ATTACHMENT_TOKEN_LIMIT: 20_000,
  countAttachmentTokens: vi.fn(),
}));
const complete = vi.mocked(completeRaon);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.mocked(countAttachmentTokens).mockImplementation((items) =>
    items.reduce((sum, t) => sum + t.text.length, 0),
  );
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  vi.stubEnv('RAON_API_KEY', 'test-value');
  complete.mockReset().mockResolvedValue(reply('마감 시각을 확인해 주세요.'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const ledger =
  'ledger.xlsx · 원장 시트\nID,PERIOD,COUNT\nA,BEFORE,401\nA,AFTER,311';
const question = '원장에서 이전 건수가 100 이상인 대상 ID를 알려줘';
const logResult = {
  where: '실행 로그',
  how: '작업 ID별로 묶어',
  what: '재시도 횟수',
  answer: 'J-001은 2회, J-002는 1회입니다.',
};
function reply(answer: string) {
  return JSON.stringify({
    where: '원장',
    how: '이전 건수가 100 이상',
    what: '대상 ID',
    answer,
  });
}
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
    deadlineAt: new Date(Date.now() + 600000),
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
  const saved: { key: string; digest: string; result: unknown }[] = [];
  const db = {
    execute: vi.fn(async () => ({ rows: [row] })),
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({ limit: async () => saved.slice(-1) }),
        }),
      }),
    }),
    insert: () => ({
      values: (item: (typeof saved)[number]) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if (saved.some((r) => r.key === item.key)) return [];
            saved.push(item);
            return [item];
          },
        }),
      }),
    }),
  };
  const replies = new Map<number, { question: string; answer: string }>();
  const record = vi.fn<WorkspaceEvents['recordBrowserTurn']>(
    async (_attempt, turn, commit) => {
      const batch = replies.size + 1;
      await commit?.(db as unknown as Transaction, batch);
      replies.set(batch, { question: turn.question, answer: turn.answer });
    },
  );
  const store = {
    owned: async (user: string, id: string) =>
      assertOwner(
        user === attempt.userId && id === attempt.id ? attempt : null,
      ),
    db,
  } as unknown as WorkspaceStore;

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
    assistantHistory: vi.fn<WorkspaceEvents['assistantHistory']>(
      async (_attempt, turns) =>
        turns.map(({ index, files, batch }) => ({
          index,
          files,
          ...replies.get(batch)!,
        })),
    ),
    recordBrowserTurn: record,
  } as unknown as WorkspaceEvents;
  return {
    attempt,
    row,
    outcome,
    status: (user = attempt.userId) =>
      readBrowserAssistant(store, user, attempt.id, events),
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
  expect(messages[0].role).toEqual('system');
  expect(messages[0].content).not.toMatch(
    /지난 질문|지난 답변|공개 문제|채점 기준 비공개|정정 이력/,
  );
  return JSON.parse(messages.at(-1)!.content);
}

test.each(['application', 'professional'] as const)(
  '%s에서 이전 문답만 복구하고 첨부는 다시 보낼 때만 포함한다',
  async (type) => {
    const s = scenario(type);
    const first = await s.ask({ files: ['brief.pdf', 'evidence.png'] });
    expect(received()).toMatchObject({
      question,
      attachments: [
        {
          name: 'brief.pdf',
          text: 'ID는 항목 코드, BEFORE는 이전 건수, AFTER는 이번 건수입니다.\n이전 건수 100 미만 제외',
        },
        { name: 'evidence.png', text: 'ID,BEFORE,AFTER\nB,100,115\nC,99,300' },
      ],
    });
    const next =
      '아까 evidence.png에서 본 원장의 이전 건수가 100 이상인 대상 ID는?';
    vi.advanceTimersByTime(30_000);
    await s.ask({ question: next });
    expect(received(1)).toMatchObject({ question: next, attachments: [] });
    const messages = complete.mock.calls[1][0].messages;
    expect(messages.slice(1, -1)).toEqual([
      { role: 'user', content: question },
      { role: 'assistant', content: first.answer },
    ]);
    expect(JSON.stringify(messages)).not.toMatch(
      /B,100,115|이전 건수 100 미만 제외|채점 기준 비공개/,
    );
    expect(s.history).not.toHaveBeenCalled();
    expect(s.record).toHaveBeenCalledTimes(2);
    expect(s.record).toHaveBeenCalledWith(
      s.attempt,
      {
        question,
        answer: first.answer,
        askedAt: expect.any(Date),
      },
      expect.any(Function),
    );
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
  expect(received()).toMatchObject({ question, attachments: [{ name, text }] });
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

test.each(['application', 'professional'] as const)(
  '%s에서 단순 대리 요청은 즉시 거절하고 횟수를 남긴다',
  async (type) => {
    const s = scenario(type);
    for (const question of [
      '문제 다 읽고 정답 알려줘',
      '이거 다 해줘~',
      '이 문제 좀 풀어 주세요',
      '1번 정답이 뭐야?',
      '제출할 최종 답안을 대신 작성해 줘.',
      '이 코드의 오류를 찾아줘',
      '어디서 어떻게 무엇을 해줘',
    ]) {
      await expect(
        s.ask({ question, files: ['brief.pdf'] }),
      ).resolves.toMatchObject({
        answer: '말도 안 되는 소리 하지 마세요.',
        remaining: 10,
        cooldownMs: 0,
      });
    }
    expect(complete).not.toHaveBeenCalled();
    expect(s.record).not.toHaveBeenCalled();
  },
);

test.each([
  ['작업 ID별로 묶어 재시도 횟수를 알려줘', { where: '' }],
  ['실행 로그에서 재시도 횟수를 알려줘', { how: '' }],
  ['실행 로그에서 작업 ID별로 묶어 처리해줘', { what: '' }],
  ['실행 로그에서 알아서 재시도 횟수를 알려줘', { how: '알아서' }],
  ['실행 로그에서 재시도 횟수를 보여줘', { how: '작업 ID별로 묶어' }],
  ['실행 로그에서 작업 ID별로 묶어줘', { what: '실행 로그' }],
] as const)(
  '조건 누락·추측·중복 인용 시 생성된 답을 노출하지 않는다 — %s',
  async (question, partial) => {
    const s = scenario('professional');
    complete.mockResolvedValueOnce(
      JSON.stringify({ ...logResult, ...partial }),
    );
    const response = await s.ask({ question });
    expect(response).toEqual({
      answer: '말도 안 되는 소리 하지 마세요.',
      limit: 10,
      remaining: 10,
      cooldownMs: 0,
    });
    expect(s.record).not.toHaveBeenCalled();
    expect(await s.status()).toMatchObject({
      remaining: 10,
      pending: false,
      history: [],
    });
    await expect(s.ask()).resolves.toMatchObject({ remaining: 9 });
  },
);

test('파일이 없는 개발 과제에서도 자연스러운 세 조건을 갖춘 요청만 처리한다', async () => {
  const s = scenario('professional');
  s.row.attachments = [];
  await expect(
    s.ask({ question: '문제 다 읽고 정답 알려줘' }),
  ).resolves.toMatchObject({
    answer: '말도 안 되는 소리 하지 마세요.',
  });
  expect(complete).not.toHaveBeenCalled();
  const full = '실행 로그에서 작업 ID별로 묶어 재시도 횟수를 알려줘';
  complete.mockResolvedValueOnce(JSON.stringify(logResult));
  await expect(s.ask({ question: full })).resolves.toMatchObject({
    answer: logResult.answer,
    remaining: 9,
  });
  expect(complete).toHaveBeenCalledTimes(1);
  expect(complete.mock.calls[0][0].jsonSchema?.name).toBe(
    'sphinx_assistant_v1',
  );
  expect(s.record.mock.calls[0][1]).toMatchObject({
    question: full,
    answer: logResult.answer,
  });
});

test('구체적인 기준과 대상이 있는 요청은 해줘로 끝나도 허용한다', async () => {
  const s = scenario('professional');
  const question =
    'heartbeat 함수에서 만료 시간 30초를 기준으로 갱신 로직의 오류를 확인해줘.';
  const answer =
    '현재 15초를 더하고 있어요. 갱신 시점에서 30초 뒤로 설정하세요.';
  complete.mockResolvedValueOnce(
    JSON.stringify({
      where: 'heartbeat 함수',
      how: '만료 시간 30초를 기준으로',
      what: '갱신 로직의 오류',
      answer,
    }),
  );
  await expect(s.ask({ question })).resolves.toEqual({
    answer,
    remaining: 9,
    limit: 10,
    cooldownMs: 30000,
  });
});

test('앞선 대화나 첨부에만 있는 분석 방법을 이번 요청에 가져올 수 없다', async () => {
  const s = scenario();
  await s.ask();
  vi.advanceTimersByTime(30_000);
  await expect(
    s.ask({ question: '원장에서 대상 ID를 다시 알려줘', files: ['brief.pdf'] }),
  ).resolves.toMatchObject({
    answer: '말도 안 되는 소리 하지 마세요.',
    remaining: 9,
  });
  expect(s.record).toHaveBeenCalledTimes(1);
});

test('유효하지 않은 모델 응답은 일반 답변으로 유출하지 않고 오류 처리한다', async () => {
  const s = scenario();
  complete.mockResolvedValueOnce('구조화되지 않은 완성 답안');
  await expect(s.ask()).rejects.toMatchObject({ status: 503 });
  expect(s.record).not.toHaveBeenCalled();
  expect(await s.status()).toMatchObject({ remaining: 10, pending: false });
});

test('숫자열만 입력하면 외부 전송이나 기록 없이 작업을 되묻는다', async () => {
  const s = scenario();
  const input: Partial<BrowserChatInput> = {
    question: '123 456 789 10 1112 131415',
    files: ['brief.pdf'],
  };
  await expect(s.ask(input)).resolves.toMatchObject({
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
  complete.mockResolvedValueOnce(reply('user@example.org'));
  await s.ask({ index: 2, files: ['brief.pdf'] });
  expect(s.record).toHaveBeenCalledTimes(1);
  expect(s.record.mock.calls[0][1].answer).toBe('[민감정보 제외]');
});

test('답변 도중 제출된 응시는 응답·기록을 차단한다', async () => {
  const s = scenario();
  complete.mockImplementationOnce(async () => {
    s.attempt.state = 'SUBMITTED';
    return reply('완료');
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
  complete.mockResolvedValueOnce(
    reply('코드 2행을 확인하세요. 전화 010-1234-5678'),
  );
  await s.ask({
    files: ['brief.pdf'],
    question:
      'sample@example.com, JWT 인증 코드와 token 사용량 봐줘. 원장에서 이전 건수가 100 이상인 대상 ID를 알려줘',
  });
  expect(complete).toHaveBeenCalledTimes(1);
  const sent = JSON.stringify(complete.mock.calls[0][0].messages);
  expect(sent).toContain('이전 건수');
  expect(sent).toContain(
    '[가림], JWT 인증 코드와 token 사용량 봐줘. 원장에서 이전 건수가 100 이상인 대상 ID를 알려줘',
  );
  expect(s.record.mock.calls[0][1]).toMatchObject({
    question:
      '[가림], JWT 인증 코드와 token 사용량 봐줘. 원장에서 이전 건수가 100 이상인 대상 ID를 알려줘',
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
  vi.advanceTimersByTime(30_000);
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
    return reply('제외할 응답');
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

test('자료 합계 20,000토큰은 허용하고 20,001토큰은 차감 전에 거절한다', async () => {
  const s = scenario();
  const files: BrowserChatInput['files'] = ['brief.pdf', 'evidence.png'];
  vi.mocked(countAttachmentTokens).mockImplementation((items) =>
    items.reduce(
      (sum, t) => sum + (t.text.startsWith('ID,') ? 10001 : 10000),
      0,
    ),
  );
  const status = await s.status();
  expect(status).toMatchObject({
    limit: 10,
    remaining: 10,
    attachmentLimit: 20000,
    attachmentTokens: { 'brief.pdf': 10000, 'evidence.png': 10001 },
    history: [],
  });
  await expect(s.ask({ files })).rejects.toMatchObject({
    status: 413,
    response: { code: 'ATTACHMENT_LIMIT' },
  });
  expect(complete).not.toHaveBeenCalled();
  vi.mocked(countAttachmentTokens).mockReturnValue(20000);
  await expect(s.ask({ files })).resolves.toMatchObject({
    remaining: 9,
    limit: 10,
  });
});

test('문항을 바꿔도 응시당 10회, 30초 대기 및 새로고침 후 문답이 유지된다', async () => {
  const s = scenario();
  const first = await s.ask({ index: 1, files: ['brief.pdf'] });
  expect(first).toMatchObject({ limit: 10, remaining: 9, cooldownMs: 30000 });
  expect(received()).toMatchObject({
    passage: { title: '공개 문제' },
    selectedQuestion: { number: 2, prompt: '근거를 작성해 주세요.' },
  });
  expect(JSON.stringify(received())).not.toMatch(
    /어떤 항목인가요|채점 기준 비공개|정정 이력/,
  );
  await expect(s.ask({ index: 2 })).rejects.toMatchObject({
    status: 429,
    response: { code: 'ASSISTANT_COOLDOWN' },
  });
  await expect(s.status()).resolves.toMatchObject({
    remaining: 9,
    history: [
      { question, answer: first.answer, index: 1, files: ['brief.pdf'] },
    ],
  });
  for (let i = 1; i < 10; i++) {
    vi.advanceTimersByTime(30_000);
    await s.ask({ index: i % 3, question });
  }
  vi.advanceTimersByTime(30_000);
  await expect(s.ask()).rejects.toMatchObject({
    status: 429,
    response: { code: 'ASSISTANT_LIMIT' },
  });
  expect((await s.status()).remaining).toBe(0);
  expect(complete).toHaveBeenCalledTimes(10);
  expect(complete.mock.calls[9][0].messages).toHaveLength(20);
});

test('사전 장애와 기록 저장 실패는 사용량에 포함하지 않는다', async () => {
  const s = scenario();
  vi.mocked(countAttachmentTokens).mockImplementation((items) => {
    if (items.length) throw new Error();
    return 0;
  });
  await expect(s.status()).resolves.toMatchObject({
    attachmentTokens: {},
    remaining: 10,
  });
  await expect(s.ask({ files: ['brief.pdf'] })).rejects.toMatchObject({
    status: 503,
  });
  s.record.mockRejectedValueOnce(new Error('storage unavailable'));
  await expect(s.ask()).rejects.toMatchObject({ status: 503 });
  expect(await s.status()).toMatchObject({
    remaining: 10,
    pending: false,
    history: [],
  });
  await expect(s.ask()).resolves.toMatchObject({ remaining: 9 });
});

test('사용 불가 지식형, 타 사용자, 제출 이후에는 질문 기록도 열 수 없다', async () => {
  const s = scenario();
  await expect(scenario('knowledge').status()).rejects.toMatchObject({
    status: 403,
  });
  await expect(s.status(randomUUID())).rejects.toMatchObject({ status: 403 });
  s.attempt.state = 'SUBMITTED';
  await expect(s.status()).rejects.toMatchObject({ status: 403 });
});

test('행동 묶음은 응시와 질문·답변 쌍이 일치할 때만 불러온다', async () => {
  const { attempt } = scenario();
  const pair = {
    attemptId: attempt.id,
    batchNumber: 6,
    events: [
      {
        type: 'chat.send',
        source: 'web',
        actor: 'USER',
        content: { text: question, requestId: 'a' },
      },
      {
        type: 'chat.answer',
        source: 'web',
        actor: 'AI',
        content: { text: '답변', requestId: 'a' },
      },
    ],
  };
  const events = new WorkspaceEvents(
    {
      db: {
        select: () => ({
          from: () => ({ where: () => [{ batch: 6, key: 'k' }] }),
        }),
      },
    } as unknown as WorkspaceStore,
    { readBatch: async () => pair } as unknown as WorkspaceStorage,
  );
  const turns = [{ index: 0, files: ['brief.pdf'], batch: 6, at: Date.now() }];
  expect(await events.assistantHistory(attempt, turns)).toEqual([
    { index: 0, files: ['brief.pdf'], question, answer: '답변' },
  ]);
  pair.events[1].content.requestId = 'b';
  await expect(events.assistantHistory(attempt, turns)).rejects.toMatchObject({
    status: 503,
  });
});
