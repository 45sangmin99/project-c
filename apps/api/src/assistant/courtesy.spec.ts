import type { AssistantRequest } from '@project-c/contracts';
import { afterEach, expect, test, vi } from 'vitest';
import {
  COURTESIES,
  findCourtesy,
  isSafeCourtesy,
  writeCourtesy,
} from './courtesy.js';
import type { ChooseTools } from './model-tools.js';

const ask = (text: string): AssistantRequest => ({
  messages: [{ role: 'user', text }],
});
const answer =
  (message: string): ChooseTools =>
  async () => [
    {
      id: 'call-1',
      type: 'function',
      function: { name: 'rewrite', arguments: JSON.stringify({ message }) },
    },
  ];
const first = () => 0;

afterEach(() => vi.useRealTimers());

test('인사와 감사만 담긴 말을 알아듣고, 부탁이 섞이면 넘긴다', () => {
  for (const text of [
    '안녕',
    '안녕하세요!',
    'ㅎㅇ',
    'ㅎㅇㅎㅇ',
    '반가워 ㅎㅎ',
  ]) {
    expect(findCourtesy(ask(text)), text).toBe('hello');
  }
  for (const text of ['고마워', '감사합니다 ㅎㅎ', '오 고마워요~', 'ㄱㅅ']) {
    expect(findCourtesy(ask(text)), text).toBe('thanks');
  }
  for (const text of ['잘 자', '수고했어', '다음에 봐요', '안녕히 계세요']) {
    expect(findCourtesy(ask(text)), text).toBe('bye');
  }
  for (const text of [
    '안녕 문제 추천해줘',
    '고마워 이제 시작하자',
    '하이브 공고 보여줘',
    'ㅋㅋㅋㅋ',
    '응',
  ]) {
    expect(findCourtesy(ask(text)), text).toBeNull();
  }
});

test('바탕 문장은 모두 그대로 보여도 되는 말이다', () => {
  for (const text of Object.values(COURTESIES).flat()) {
    expect(isSafeCourtesy(text), text).toBe(true);
  }
});

test('모델이 바꿔 쓴 말로 답하고, 이상하면 정해 둔 문장으로 답한다', async () => {
  const [base] = COURTESIES.hello;
  const write = (message: string) =>
    writeCourtesy('hello', ask('안녕'), answer(message), first);

  expect(await write('반가워요! 오늘도 안녕하세요.')).toBe(
    '반가워요! 오늘도 안녕하세요.',
  );
  for (const strange of [
    '안녕하시네요! 무공고 준비 도와드릴 게 있으면 말씀해 주세요.',
    '안녕! 오늘도 반가워.',
    '안녕하세요! 문제 3개를 골라 봤어요.',
    `안녕하세요! ${'오늘도 반가워요. '.repeat(8)}`,
  ]) {
    expect(await write(strange), strange).toBe(base);
  }
});

test('모델이 실패하거나 늦으면 정해 둔 문장으로 답하고, 방금 한 말은 되풀이하지 않는다', async () => {
  const [base, second] = COURTESIES.thanks;
  expect(
    await writeCourtesy(
      'thanks',
      ask('고마워'),
      () => Promise.reject(new Error('실패')),
      first,
    ),
  ).toBe(base);

  vi.useFakeTimers();
  const late = writeCourtesy(
    'thanks',
    {
      messages: [
        { role: 'assistant', text: base },
        { role: 'user', text: '고마워' },
      ],
    },
    () => new Promise(() => undefined),
    first,
  );
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await late).toBe(second);
});
