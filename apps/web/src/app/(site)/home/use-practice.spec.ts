import { it, expect } from 'vitest';
import { personalPlan, destination, type Practice } from './use-practice';
const task: Practice = {
  id: 'a',
  client: '무신사',
  role: '백엔드',
  state: 'new',
};
const design: Practice = {
  id: 'b',
  client: '토스',
  role: '프로덕트 디자이너',
  state: 'new',
  company: '다른 회사',
};
const jobs = [{ id: 'job', company: '무신사', deadline: '2027-01-15' }];
it('지원 목표를 지정하지 않으면 첫 과제나 공고를 추천하지 않는다', () => {
  const plan = personalPlan([task, design], jobs);
  expect(plan.current).toBeUndefined();
  expect(plan.job).toBeUndefined();
});
it('공고의 기업과 과제의 출처를 구분한다', () => {
  const plan = personalPlan([task, design], jobs, {
    company: '토스',
    role: '디자인',
  });
  expect(plan.current).toBe(design);
  expect(plan.job).toBeUndefined();
  expect(
    personalPlan([design], jobs, { company: '다른 회사' }).current,
  ).toBeUndefined();
});
it('가장 최근에 풀던 과제와 지원할 기업의 마감일을 함께 보여준다', () => {
  const active: Practice = {
    ...design,
    state: 'paused',
    activity: 5,
    attemptId: 'example',
  };
  const plan = personalPlan(
    [task, { id: 'c', state: 'in-progress', activity: 2 }, active],
    jobs,
    { company: '무신사' },
  );
  expect(plan.current).toBe(active);
  expect(plan.job).toBe(jobs[0]);
  expect(destination(active)).toBe('/problems/b/solve?attempt=example');
});
it('진행 중인 풀이가 없으면 최근 제출 결과로 연결한다', () => {
  const submitted: Practice = { ...design, state: 'completed', activity: 3 };
  expect(personalPlan([task, submitted], jobs).current).toBe(submitted);
  expect(destination(submitted)).toBe('/problems/b/result');
});
