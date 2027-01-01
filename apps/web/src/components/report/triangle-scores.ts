import { SKILLS, type Skill, type SkillScores } from './skills';

export const axes = ['기술', '의도', '인지'] as const;
export type TriangleScores = Record<(typeof axes)[number], number>;

// 홈과 리포트 비교 차트용 예시 점수
export const exampleMe: TriangleScores = { 기술: 96, 의도: 75, 인지: 32 };
export const exampleUsers: TriangleScores = { 기술: 67, 의도: 72, 인지: 67 };

type Axis = (typeof axes)[number];
type AxisInput = {
  skill: string;
  axis: Axis;
};

const DEFAULT_AXES: Record<Skill, Axis> = {
  결과물: '기술',
  설계: '의도',
  소통: '의도',
  검증: '의도',
  '리소스 활용': '의도',
  이해도: '인지',
};

export type AxisScores = Record<Axis, number | null>;

// 채용 리포트는 화면마다 항목 순서가 다르므로 이름으로 묶는다.
// 배점이 없는 축은 0점과 구분한다.
export function hiringAxes(report: {
  skills: readonly string[];
  points: readonly number[];
  weights: readonly number[];
  task: { criteria: readonly AxisInput[] };
}): AxisScores {
  const points = { 기술: 0, 의도: 0, 인지: 0 };
  const weights = { 기술: 0, 의도: 0, 인지: 0 };
  report.skills.forEach((name, index) => {
    const skill = SKILLS.find((key) => key === name);
    if (!skill || !report.weights[index]) return;
    const axis =
      report.task.criteria.find((item) => item.skill === skill)?.axis ??
      DEFAULT_AXES[skill];
    points[axis] += report.points[index];
    weights[axis] += report.weights[index];
  });
  function score(axis: Axis) {
    return weights[axis]
      ? Math.round((100 * points[axis]) / weights[axis])
      : null;
  }
  return { 기술: score('기술'), 의도: score('의도'), 인지: score('인지') };
}

// 개인 연습에서는 각 세부 역량이 똑같이 100점 만점이다.
export function practiceAxes(scores: SkillScores): TriangleScores {
  function score(axis: Axis) {
    const skills = SKILLS.filter((skill) => DEFAULT_AXES[skill] === axis);
    return Math.round(
      skills.reduce((sum, skill) => sum + scores[skill], 0) / skills.length,
    );
  }
  return { 기술: score('기술'), 의도: score('의도'), 인지: score('인지') };
}
