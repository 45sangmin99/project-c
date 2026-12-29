// Ratings for the development opening's synthetic application templates only.
export const rubric = [
  {
    title: '직무 관련 경험',
    points: [0, 8, 15, 20],
    labels: [
      '참여 이력만 기재',
      '업무 분야와 역할 제시',
      '담당한 기능과 운영 업무 명시',
      '업무 중 내린 결정과 근거까지 제시',
    ],
  },
  {
    title: '프로젝트 기여',
    points: [0, 5, 18, 26, 32, 40],
    labels: [
      '참여 이력만 기재',
      '팀 내 직군만 명시',
      '직접 구현한 기능 명시',
      '구현한 기능을 배포',
      '배포·사용 규모와 개선 내용 제시',
      '같은 지표로 개선 전후를 비교',
    ],
  },
  {
    title: '직무 기술',
    points: [0, 5, 10, 15, 20, 25],
    labels: [
      '학습 이력만 기재',
      '개인 실습',
      '팀 프로젝트에 적용',
      '적용한 프로젝트와 기술 명시',
      '배포 후 유지보수에 활용',
      '기술 선택의 대안과 제약 설명',
    ],
  },
  {
    title: '지원 동기',
    points: [0, 3, 9, 15],
    labels: [
      '희망 직무만 기재',
      '관심을 갖게 된 계기 제시',
      '경험에서 발견한 문제와 직무 연결',
      '입사 후 구현하고 싶은 기능까지 명시',
    ],
  },
];
// The three internship periods describe identical responsibilities.
// Deployment scope and a measured change in the same metric are different evidence.
export function grade(levels: number[], projectText: string) {
  const [work, project, tools, motive] = levels;
  const beforeAfter =
    /\d+(?:시간|분|초)에서\s*\d+(?:시간|분|초)|\d+(%|건|회|명)에서\s*\d+\1/.test(
      projectText,
    );
  const bands = [
    Math.min(work, 2),
    project === 4 && beforeAfter ? 5 : project,
    tools,
    [0, 1, 2, 2, 3][motive],
  ];
  const points = bands.map((band, i) => rubric[i].points[band]);
  return { points, total: points.reduce((a, b) => a + b, 0) };
}
