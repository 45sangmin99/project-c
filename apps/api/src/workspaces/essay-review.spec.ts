import type { OfficeReview } from '@project-c/contracts';
import { test, expect, vi } from 'vitest';
import { judgeEssay, verifyEssay } from './essay-review.js';
import { verifyAdvice } from './conversation-review.js';

const code = [{ text: 'api.py:if not text: return None', source: 'api.py:7' }];
const checks = ['U1', 'U2'].map((id) => ({
  id,
  pass: true,
  evidence: [],
}));
const answer = '빈 본문은 저장하지 않는다. 다음 요청의 검색 횟수를 비교한다.';
const note = {
  title: '빈 본문 처리',
  review: '빈 결과를 반환하는 조건을 설명했어요.',
  retry: '같은 질문을 다시 보낸 뒤 검색 횟수를 비교해 보세요.',
};
test('대화의 가설과 알려진 위험을 구분한다', () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const input = {
    prompt: '정규화 결과도 저장할까?',
    reply: '비교해 볼 수 있어요.',
  };
  expect(verifyAdvice(input, { ...note, effect: 'promising' }).mark).toBe('!?');
  expect(verifyAdvice(input, { ...note, effect: 'risk' }).mark).toBe('?!');
  expect(() =>
    verifyAdvice(input, { ...note, effect: 'promising', retry: '' }),
  ).toThrow();
});
test('서술형의 여섯 단계와 극단 판정의 인용 검증', () => {
  const evidence = {
    claim: '빈 본문은 저장하지 않는다',
    test: '다음 요청의 검색 횟수를 비교한다',
    snippet: 'if not text: return None',
    line: 1,
  };
  for (const [kind, mark] of Object.entries({
    insight: '!!',
    reasoned: '!',
    hypothesis: '!?',
    basic: '✓',
    gap: '?!',
  })) {
    expect(
      verifyEssay(answer, code, checks, { ...note, ...evidence, kind }).mark,
    ).toBe(mark);
  }
  const high = { ...note, ...evidence, kind: 'insight' };
  expect(verifyEssay(answer, code, checks, { ...high, test: '' }).mark).toBe(
    '!',
  );
  expect(verifyEssay(answer, code, [], high).mark).toBe('!');
  const low = {
    ...note,
    ...evidence,
    kind: 'contradiction',
    claim: '빈 본문이면 성공을 반환한다',
    test: '',
  };
  expect(verifyEssay(low.claim, code, [], low).mark).toBe('??');
  expect(() => verifyEssay(answer, code, [], low)).toThrow();
  expect(() => verifyEssay(low.claim, code, checks, low)).toThrow();
  expect(() => verifyEssay(low.claim, code, [], { ...low, line: 2 })).toThrow();
});
test('서술형은 질문, 답안, 제출 코드, 이해도 증거만 한 번 대조한다', async () => {
  vi.stubEnv('WORKSPACE_RAON_OPT_OUT_CONFIRMED', 'true');
  const office = {
    plan: { question: '어떤 경우 저장하나요?' },
    checks: [...checks, { id: 'P1', evidence: ['대화 원문'] }],
  } as unknown as OfficeReview;
  const ask = vi.fn(async (prompt: string) => {
    expect(prompt).not.toContain('대화 원문');
    expect(prompt).toContain(answer);
    expect(prompt).toContain(code[0].text);
    return { ...note, kind: 'basic' };
  });
  expect((await judgeEssay(office, answer, code, ask)).mark).toBe('✓');
  expect(ask).toHaveBeenCalledTimes(1);
});
