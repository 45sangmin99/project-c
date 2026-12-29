import { expect, it } from 'vitest';
import { ongoingEntries } from './assessment-session';
import {
  developerResult,
  weights,
  task,
  criteria,
  caseGroups,
} from './developer-results';
it('개발 공채의 채점 완료자 전원이 같은 공통 과제의 배점과 결과물 검사를 사용한다', () => {
  const entries = ongoingEntries(
    Array.from({ length: 39 }, (_, i) => String(i)),
  );
  const graded = [...entries.values()].filter((e) => e.state === '채점 완료');
  expect(graded).toHaveLength(16);
  expect(task.title).toBe('중복 결제 방지 로직 검토');
  expect(weights.reduce((sum, w) => sum + w, 0)).toBe(100);
  expect(criteria.map((c) => c.maxPoints)).toEqual(weights);
  expect(task.checks).toHaveLength(4);
  expect(caseGroups.flatMap((g) => g.cases.map((c) => c.index)).sort()).toEqual(
    [0, 1, 2, 3],
  );
  const prompts = new Set<string>();
  for (const e of graded) {
    const { scores, evidence, total } = developerResult(e.reportIndex);
    expect(total).toBeLessThan(100);
    prompts.add(evidence.prompt);
    expect(scores[1]).toBe(25 * evidence.tests.filter(Boolean).length);
    expect(total).toEqual(
      Math.round(
        scores.reduce(
          (sum, n, i) => sum + (n * criteria[i].maxPoints) / 100,
          0,
        ),
      ),
    );
  }
  expect(prompts.size).toBe(graded.length);
});
