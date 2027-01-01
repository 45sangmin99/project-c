import { assistantRequestSchema } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  createUserTurn,
  toRequest,
  type Turn,
  createReplyTurn,
  replaceOpening,
} from './conversation';

const answered: Turn = {
  role: 'assistant',
  text: '조건에 맞는 문제를 1개 찾았어요.',
  reply: {
    text: '조건에 맞는 문제를 1개 찾았어요.',
    page: null,
    start: null,
    results: [],
    jobs: [],
    followUps: [],
    problems: [
      {
        id: 'musinsa',
        title: '수강신청',
        client: '무신사',
        job: '백엔드',
        request: '만드세요.',
        timeLimitMinutes: 180,
        progress: 'not-started',
        fit: 'match',
        reason: '맞아요.',
        canStart: false,
        href: '/problems/musinsa',
      },
    ],
  },
};

test('대화가 길어도 서버가 받는 최근 대화만 보낸다', () => {
  const turns = [
    ...Array.from({ length: 8 }, () => [
      createUserTurn('질문'),
      answered,
    ]).flat(),
    createUserTurn('두 번째 문제는?'),
  ];

  const request = toRequest(turns);

  expect(assistantRequestSchema.parse(request).messages).toHaveLength(9);
  expect(request.messages.at(-2)).toMatchObject({ problemIds: ['musinsa'] });
});

test('긴 글은 붙여넣은 공고로 보내고, 다음 질문에는 다시 보내지 않는다', () => {
  const pasted = createUserTurn('가'.repeat(9000));

  expect(
    assistantRequestSchema.parse(toRequest([pasted])).posting,
  ).toHaveLength(8000);
  expect(
    toRequest([pasted, answered, createUserTurn('다른 건?')]).posting,
  ).toBeUndefined();
});

test('먼저 건네는 말은 사용자가 말하기 전에만 바뀐다', () => {
  const first = createReplyTurn('이 문제를 풀어 볼까요?');
  const next = createReplyTurn('다른 문제를 골랐어요.');
  expect(replaceOpening([first], next)).toEqual([next]);

  const talking = [first, createUserTurn('그거 시작해줘')];
  expect(replaceOpening(talking, next)).toBe(talking);
});
