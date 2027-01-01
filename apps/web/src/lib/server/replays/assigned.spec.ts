import { expect, test, vi } from 'vitest';
import { exampleRounds } from './example-rounds';
import { assignedCases, completedExamples } from './assigned';

vi.mock('@/lib/practice-catalog', () => ({
  getProblem: async () => ({
    title: '대학교 수강신청 시스템',
    client: '무신사',
    job: '백엔드',
  }),
}));

test.each(['member', 'operator', 'new-member'])(
  '%s에게 무신사 공통 풀이 다섯 회차를 제공한다',
  async (owner) => {
    const cases = assignedCases(owner);
    expect(cases.map((c) => [c.problemId, c.id])).toEqual([['musinsa', 'M12']]);
    expect(exampleRounds(cases[0]).map((r) => r.round)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(await completedExamples(owner)).toMatchObject([
      { href: '/problems/musinsa/result?case=M12', score: 74.67, maximum: 120 },
    ]);
  },
);

test('비로그인 상태에는 공통 기록이 없다', async () => {
  expect(assignedCases('')).toEqual([]);
  expect(await completedExamples('')).toEqual([]);
});
