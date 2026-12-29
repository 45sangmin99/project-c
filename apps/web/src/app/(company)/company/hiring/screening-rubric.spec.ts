import { it, expect } from 'vitest';
import { grade, rubric } from './screening-rubric';
import { sampleScreening } from '../../../../../scripts/hiring/screening';
import { resumeSections } from '../../../../../scripts/hiring/application';
import { samples } from '../../../../../scripts/hiring/developer-samples';
import {
  developerResult,
  task,
  weights,
  skills,
  caseGroups,
} from '../../../../../scripts/hiring/developer-results';
import { reviewSample } from './sample-review';
it('인턴 기간이나 직함만 바뀌어도 같은 업무는 동점', () => {
  expect(grade([2, 2, 2, 2], '')).toEqual(grade([4, 2, 2, 2], ''));
  expect(grade([0, 0, 0, 0], '').total).toBe(0);
  expect(rubric.reduce((s, r) => s + r.points.at(-1)!, 0)).toBe(100);
});
it('배포 규모와 개선 전후 수치를 구분하고 프로젝트 외 배점은 유지', () => {
  const a = grade([2, 4, 3, 1], '8곳에 배포했습니다.');
  const b = grade([2, 4, 3, 1], '집계 시간을 3시간에서 20분으로 줄였습니다.');
  expect(a.points).toEqual([15, 32, 15, 3]);
  expect(b.points).toEqual([15, 40, 15, 3]);
});
it('전체 개발 공채의 카드와 지원서 합계가 일치', () => {
  const { generated, profiles } = sampleScreening('dev');
  const totals = generated
    .filter((p) => p.jobId === 'dev')
    .map((p) => {
      const a = profiles.get(p.id)!;
      const rows = resumeSections(a);
      const detail = grade(
        rows.map((r) => [10, 14, 18, 23, 25].indexOf(r.points)),
        rows[1].body,
      );
      expect(detail.total).toEqual(grade(a.levels, a.result).total);
      return detail.total;
    });
  expect(totals).toHaveLength(4165);
  expect(Math.min(...totals)).toBe(0);
  expect(Math.max(...totals)).toBeLessThan(100);
});
it('16개 제출물의 통과 건수와 항목별 근거로 점수를 재계산', () => {
  const totals = Object.keys(samples).map((k) => {
    const r = reviewSample({
      ...developerResult(+k),
      weights,
      skills: [...skills],
      task,
      caseGroups: caseGroups.map((g) => ({ ...g, cases: [...g.cases] })),
      question: '',
      idealCandidate: '',
    });
    expect('reviewNotes' in r).toBe(true);
    expect(r.scores[1]).toEqual(r.evidence.tests.filter(Boolean).length * 25);
    expect(r.total).toBe(Math.round(r.points.reduce((a, b) => a + b, 0)));
    return r.total;
  });
  expect(totals).toHaveLength(16);
  expect(Math.max(...totals)).toBeLessThan(100);
});

it('39명의 초대 순번별 제출물과 점수·공개 및 비공개 테스트를 대조', async () => {
  const { completeSample } = await import('./remaining-reviews');
  const base = {
    ...developerResult(0),
    weights,
    skills: [...skills],
    task,
    caseGroups: caseGroups.map((g) => ({ ...g, cases: [...g.cases] })),
    question: '',
    idealCandidate: '',
  };
  const prompts = new Set<string>();
  for (let i = 0; i < 39; i++) {
    const extra = completeSample(i, base);
    expect(!!extra).toBe(!samples[i]);
    const r = extra ?? reviewSample({ ...base, ...developerResult(i) });
    prompts.add(r.evidence.prompt);
    expect(r.evidence.tests).toHaveLength(4);
    expect(r.scores[1]).toBe(r.evidence.tests.filter(Boolean).length * 25);
    expect(r.total).toBe(Math.round(r.points.reduce((a, b) => a + b, 0)));
    expect(r.total).toBeLessThan(100);
  }
  expect(prompts.size).toBe(39);
});
