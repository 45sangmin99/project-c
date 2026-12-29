import { expect, it } from 'vitest';
import { compareFacts } from './hiring-discussion';
const data = {
  requirements: [
    { name: '실무', compare: 'gte', target: 36, unit: '개월' },
    { name: '배포', compare: 'present', target: 0, unit: '' },
  ],
  people: ['가', '나', '다', '라'].map((name, i) => ({
    name,
    observations: [
      { fact: '실무 기간', value: i === 1 ? 35 : 36, status: 'present' },
      {
        fact: '배포 경험',
        value: 0,
        status: ['present', 'present', 'unknown', 'absent'][i],
      },
    ],
  })),
};
it('경계의 포함 여부와 미달, 명시적 부재, 자료 부족을 구분한다', () => {
  const labels = compareFacts(data, '가 나 다 라')
    .split('\n')
    .map((s) => s.split(' — ')[0]);
  expect(labels).toEqual([
    '가 · 필수 충족',
    '나 · 필수 미달',
    '다 · 확인 필요',
    '라 · 필수 미달',
  ]);
  const strict = structuredClone(data);
  strict.requirements[0].compare = 'gt';
  expect(compareFacts(strict, '가 나 다 라')).not.toContain('필수 충족');
});
it('제시되지 않은 대상과 항목이 모자란 답은 사용하지 않는다', () => {
  expect(() => compareFacts(data, '나 다 라')).toThrow();
  const partial = structuredClone(data);
  partial.people[0].observations.pop();
  expect(() => compareFacts(partial, '가 나 다 라')).toThrow();
});
