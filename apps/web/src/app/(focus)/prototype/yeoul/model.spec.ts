import { expect, test, vi } from 'vitest';
import { requestReply, simulate } from './model';
import { FIRST_PROMPT, STARTER, type Turn } from './task';

const FIRST: Turn = {
  question: FIRST_PROMPT,
  files: ['schedule'],
  answer: '',
  mode: 'pending',
};

test('모델 요청 실패 뒤에도 자료를 추가해서 공지를 수정할 수 있다', async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal('fetch', request);
  try {
    const signal = new AbortController().signal;
    const first = await requestReply([FIRST], signal);
    expect(first.mode).toBe('demo');
    expect(first.answer).not.toContain('주문 내역');
    const next = await requestReply(
      [
        { ...FIRST, ...first },
        { ...FIRST, question: '첨부한 내용도 반영해 줘.', files: ['scope'] },
      ],
      signal,
    );
    expect(next.answer).toContain('주문 내역');
  } finally {
    vi.unstubAllGlobals();
  }
});

test('긴 초안이 포함된 모의 답변도 다음 대화의 길이 제한을 지킨다', () => {
  const reply = simulate([
    {
      ...FIRST,
      question: '자료 내용 보여줘',
      files: ['draft', 'scope'],
      draft: '🙂'.repeat(2000),
    },
  ]);
  expect(reply.answer.length).toBeLessThanOrEqual(4000);
  expect(reply.answer).toMatch(/🙂…$/);
});

test('자료가 없는 첫 추천 문장에는 공지 정답 대신 필요한 자료를 설명한다', () => {
  const reply = simulate([{ ...FIRST, question: STARTER, files: [] }]);
  expect(reply.answer).toContain('자료');
  expect(reply.answer).not.toContain('7월');
});
