import { samples } from './developer-samples';
import { blankAssessment } from '../../src/components/company/assessment/examples';
import { suggestAssessment } from '../../src/components/company/builder/local-planner';
import descriptions from './demo-descriptions.json';

// 이미 응시한 기수의 시연용 공고. 이후 편집 중인 공고나 새 평가를 참조하지 않는다.
const opening = descriptions['개발자'];
export const cohort = suggestAssessment({
  ...blankAssessment(
    'sample-development-2027-v1',
    new Date('2026-12-26T03:00:00Z'),
  ),
  jobRole: '신입 개발자',
  title: '신입 개발자 공통 실무 평가',
  jobDescription: opening.description,
  idealCandidate: opening.idealCandidate,
});
export const task = cohort.problems[0];
export const skills = [
  '설계',
  '결과물',
  '검증',
  '이해도',
  '소통',
  '리소스 활용',
] as const;
export const weights = skills.map((skill) => cohort.weights[skill]);
export const criteria = skills.map((skill) =>
  task.criteria.find((item) => item.skill === skill)!,
);

export function developerResult(index: number) {
  const evidence = samples[index];
  if (!evidence) throw new Error('시연용 제출 기록을 찾을 수 없습니다.');
  const [design, verification, understanding, communication, resources] =
    evidence.levels;
  const scores = [
    design,
    evidence.tests.filter(Boolean).length,
    verification,
    understanding,
    communication,
    resources,
  ].map((n) => n * 25);
  const points = scores.map((n, i) => (n * weights[i]) / 100);
  const total = Math.round(points.reduce((sum, n) => sum + n, 0));
  return { evidence, scores, points, total };
}

// 공개 자료에 있는 두 주문과 별도로, 시간 간격과 서버 수를 바꾼 검토용 시연 입력.
export const caseGroups = [
  {
    name: '공개 케이스',
    cases: [
      {
        index: 1,
        label: 'A · 같은 주문을 1분 뒤 다시 요청',
        expected: 'A 승인 1건',
        failed: 'A 중복 승인',
      },
      {
        index: 2,
        label: 'B · 같은 고객과 금액, 다른 주문 번호',
        expected: 'B 별도 승인',
        failed: 'B 승인 거절',
      },
    ],
  },
  {
    name: '비공개 케이스',
    cases: [
      {
        index: 0,
        label: 'C · 같은 주문을 10분 뒤 다시 요청',
        expected: 'C 승인 1건',
        failed: 'C 중복 승인',
      },
      {
        index: 3,
        label: 'D · 서버 두 대에 같은 주문 동시 요청',
        expected: 'D 승인 1건',
        failed: 'D 중복 승인',
      },
    ],
  },
] as const;
