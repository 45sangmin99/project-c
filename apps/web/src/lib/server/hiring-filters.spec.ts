import { expect, it } from 'vitest';
import {
  runQuery,
  type Context,
} from '../../app/(company)/company/hiring/agent-tools';
import { jobStep, type Step } from '../hiring-plan';
import { verifiedFilter } from './hiring-filters';

const ctx: Context = {
  people: Array.from({ length: 1280 }, (_, i) => ({
    id: String(i),
    name: '가상',
    jobId: 'job',
    stage: '서류',
    email: '',
    inviteId: null,
    revision: 1,
    screeningScore: i % 101,
    position: ['백엔드', '프론트엔드', '프로덕트 디자인'][i % 3],
  })),
  selected: new Set(),
  entries: new Map(),
  state: () => '',
};
function filter(q: string, proposal: Partial<Step> = {}) {
  const step = verifiedFilter(q, ctx, jobStep.parse(proposal));
  if (typeof step === 'string') throw Error(step);
  return step;
}
it('이동 대상과 메모 인원을 혼동하지 않는다', () => {
  const step = filter(
    '서류 상위 500명을 AI 평가로 옮기고 그중 상위 100명에게 “90점 이상” 메모',
    { action: 'move', take: 100 },
  );
  expect(step).toMatchObject({
    action: 'move',
    stage: '서류',
    take: 500,
    order: 'high',
  });
  expect(runQuery(step, ctx, undefined, undefined, new Map()).ids).toHaveLength(
    500,
  );
});
it.each([
  ['서류 1위부터 120위까지', 120, 'high'],
  ['서류 1,000명', 1000, 'high'],
  ['서류 상위 오십 명', 50, 'high'],
  ['서류 bottom 12명', 12, 'low'],
  ['서류 저득점순 35명', 35, 'low'],
  ['서류 가장 낮은 열 명', 10, 'low'],
])('인원 단위와 방향을 검증한다 %s', (q, take, order) => {
  expect(filter(q)).toMatchObject({ take, order });
});
it.each([
  '101위부터 150위까지',
  '50등 한 명만',
  '상위 10%',
  '직무별 3명씩',
  '상위 100명 중 백엔드만',
  '서류 100등 컷이 몇 점이야?',
  '101점 이상',
  '5001명',
])('지원하지 않는 범위를 확대하지 않는다 %s', (q) => {
  expect(typeof verifiedFilter(q, ctx, jobStep.parse({ take: 50 }))).toBe(
    'string',
  );
});
it('직무와 점수 범위, 배타적 경계와 동점을 유지한다', () => {
  expect(filter('프론트엔드 서류 82점 이상')).toMatchObject({
    roles: ['프론트엔드'],
    min: 82,
  });
  expect(filter('서류 80점만')).toMatchObject({ min: 80, max: 80 });
  expect(filter('서류 95점부터 80점까지')).toMatchObject({ min: 80, max: 95 });
  expect(filter('서류 80점 이상 90점 미만')).toMatchObject({
    min: 80,
    conditions: [{ lt: 90 }],
  });
  expect(filter('서류 80점 초과')).toMatchObject({ conditions: [{ gt: 80 }] });
  const step = filter('서류 상위 50명 동점자 모두 포함');
  expect(
    runQuery(step, ctx, undefined, undefined, new Map()).ids.length,
  ).toBeGreaterThan(50);
  expect(filter('서류 점수 동점자끼리만')).toMatchObject({
    tiedMetric: '서류',
  });
});
it('AI 점수와 전형을 구분하고 후속 질문의 범위를 유지한다', () => {
  expect(filter('AI 평가 점수 높은 순으로 10명')).toMatchObject({
    metric: 'AI',
    take: 10,
  });
  expect(filter('AI 평가 전형에 있는 서류 점수 80점 이상')).toMatchObject({
    metric: '서류',
    stage: 'AI 평가',
    min: 80,
  });
  expect(filter('서류 점수는 높은데 AI 점수가 낮은 사람 명단')).toMatchObject({
    conditions: [
      { metric: '서류', relative: 'above' },
      { metric: 'AI', relative: 'below' },
    ],
  });
  const proposal = {
    from: 'selected',
    stage: 'AI 평가',
    metric: 'AI',
    state: '채점 완료',
  } as const;
  expect(filter('선택한 명단 상위 3명', proposal)).toMatchObject({
    ...proposal,
    take: 3,
  });
  expect(filter('선택한 명단', proposal)).toEqual(jobStep.parse(proposal));
});
