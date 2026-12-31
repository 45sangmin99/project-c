import type { AssistantReply } from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createReplyTurn } from './conversation';

const KEY = 'sphinx:assistant';
const reply: AssistantReply = {
  text: '문제를 찾았어요.',
  page: null,
  start: null,
  results: [],
  jobs: [],
  problems: [],
  followUps: [],
};
let items: Map<string, string>;

/** 새로 고친 것처럼 모듈의 상태를 처음으로 되돌린다. sessionStorage는 남는다. */
async function reload() {
  vi.resetModules();
  return import('./conversation-store');
}

const texts = (store: Awaited<ReturnType<typeof reload>>): string[] =>
  store.getConversation().turns.map(({ text }) => text);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-31T03:00:00Z');
  items = new Map();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(reply)),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('새로 고쳐도 같은 회원이 오늘 나눈 대화와 정한 목표를 잇는다', async () => {
  const store = await reload();
  store.openConversation('member');
  await store.askConversation('백엔드 준비 중이야');
  store.noteGoal('백엔드 준비 중이야', '백엔드');

  const next = await reload();
  next.openConversation('member');
  expect(next.getConversation().turns).toEqual([
    { role: 'user', text: '백엔드 준비 중이야', goal: '백엔드' },
    { role: 'assistant', text: reply.text, reply },
  ]);
});

test('다른 회원이 로그인하면 앞 회원의 대화를 보이지 않고 지운다', async () => {
  const store = await reload();
  store.openConversation('member');
  await store.askConversation('질문');
  store.openConversation('other');
  expect(texts(store)).toEqual([]);
  expect(items.has(KEY)).toBe(false);

  store.openConversation('member');
  expect(texts(store)).toEqual([]);
});

test('날이 바뀌면 새로 시작해 먼저 권하는 말을 다시 듣게 한다', async () => {
  const store = await reload();
  store.openConversation('member');
  await store.askConversation('질문');
  // 한국 시각으로 1월 1일 0시 30분
  vi.setSystemTime('2026-12-31T15:30:00Z');

  const next = await reload();
  next.openConversation('member');
  expect(texts(next)).toEqual([]);
  // 새로 고치지 않고 열어 둔 탭도 같다.
  store.openConversation('member');
  expect(texts(store)).toEqual([]);
});

test('먼저 건넨 말만 있으면 저장하지 않는다', async () => {
  const store = await reload();
  store.openConversation('member');
  store.setOpening(createReplyTurn('이 문제를 풀어 볼까요?'));
  expect(items.size).toBe(0);
  store.answerLocally('시작할래요', createReplyTurn('시작할까요?'));

  const next = await reload();
  next.openConversation('member');
  expect(texts(next)).toEqual([
    '이 문제를 풀어 볼까요?',
    '시작할래요',
    '시작할까요?',
  ]);
});

test('답을 받기 전에 새로 고치면 물어본 말을 입력칸에 돌려놓는다', async () => {
  vi.mocked(fetch).mockReturnValue(new Promise(() => undefined));
  const store = await reload();
  store.openConversation('member');
  void store.askConversation('질문');
  expect(store.getConversation().isAsking).toBe(true);

  const next = await reload();
  next.openConversation('member');
  expect(next.getConversation()).toMatchObject({
    turns: [],
    input: '질문',
    isAsking: false,
  });
});

test('답을 받지 못하면 그 말만 되돌리고 앞의 대화는 남긴다', async () => {
  const store = await reload();
  store.openConversation('member');
  await store.askConversation('첫 질문');
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 504 }));
  await store.askConversation('다음 질문');

  expect(texts(store)).toEqual(['첫 질문', reply.text]);
  expect(store.getConversation().input).toBe('다음 질문');
  expect(store.getConversation().failure).not.toBeNull();
});

test('새 대화를 누르면 기다리던 답이 뒤늦게 와도 넣지 않는다', async () => {
  let answer: (response: Response) => void = () => undefined;
  vi.mocked(fetch).mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const store = await reload();
  store.openConversation('member');
  const asking = store.askConversation('질문');
  store.resetConversation();
  answer(Response.json(reply));

  expect(await asking).toBeNull();
  expect(texts(store)).toEqual([]);
  expect(items.size).toBe(0);
});

test('다시 연 대화는 이미 보여 준 것으로 두고 새로 온 말만 떠오르게 한다', async () => {
  const store = await reload();
  store.openConversation('member');
  await store.askConversation('질문');
  expect(store.getConversation().settled).toBe(0);

  const next = await reload();
  next.openConversation('member');
  expect(next.getConversation().settled).toBe(2);
  await next.askConversation('다음 질문');
  expect(next.getConversation().settled).toBe(2);
  // 화면을 옮겼다 돌아오면 모두 지난 대화다.
  next.settleTurns();
  expect(next.getConversation().settled).toBe(4);
  next.resetConversation();
  expect(next.getConversation().settled).toBe(0);
});
