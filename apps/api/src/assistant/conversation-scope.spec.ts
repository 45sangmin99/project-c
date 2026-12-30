import type { AssistantRequest } from '@project-c/contracts';
import { expect, test } from 'vitest';
import type { AssistantData } from './assistant-tools.js';
import { scopeConversation } from './conversation-scope.js';

const data: AssistantData = {
  today: '2026-12-31',
  progress: {},
  active: null,
  submitted: [],
  graded: [],
  posts: [],
  practices: ['a', 'b', 'c'].map((id) => ({
    id,
    title: id,
    client: '',
    job: '',
    request: '',
    audience: '',
    keywords: [],
    timeLimitMinutes: null,
    text: '',
    workspace: null,
  })),
};
const scope = (text: string) => {
  const request: AssistantRequest = {
    messages: [
      { role: 'user', text: '백엔드 문제 추천해줘' },
      { role: 'assistant', text: '찾았어요.', problemIds: ['a', 'b'] },
      { role: 'user', text },
    ],
  };
  const scoped = scopeConversation(data, request);
  return {
    ids: scoped.data.practices.map(({ id }) => id).join(''),
    messages: scoped.request.messages.length,
  };
};

test.each([
  ['그중에 Go로 푸는 걸로 시작해줘', 'ab'],
  ['그 문제들 중에 타입스크립트 있어?', 'ab'],
  ['다른 거 추천해줘', 'c'],
  ['방금 보여준 거 말고 결제 다루는 걸로 찾아줘', 'c'],
])('"%s"는 보여 준 문제를 기준으로 범위를 정한다', (text, ids) => {
  expect(scope(text)).toEqual({ ids, messages: 3 });
});

test('새로 완전한 부탁을 하면 앞 대화를 섞지 않고, 이어지는 말이면 남긴다', () => {
  expect(scope('회계 문제 있으면 시작해줘')).toEqual({
    ids: 'abc',
    messages: 1,
  });
  expect(scope('이번 주 중에 풀 문제 추천해줘')).toEqual({
    ids: 'abc',
    messages: 1,
  });
  expect(scope('모바일은 없어?').messages).toBe(3);
  expect(scope('두 번째 문제 시작할래').messages).toBe(3);
  expect(scope('이 문제 시작할래').messages).toBe(3);
});
