/** 점수 차트의 맨 위부터 시계 방향 순서. 순서가 바뀌면 같은 점수도 다른 모양이 되므로 바꾸지 않는다. */
export const SKILLS = [
  '설계',
  '결과물',
  '리소스 활용',
  '이해도',
  '검증',
  '소통',
] as const;

export type Skill = (typeof SKILLS)[number];

/** 역량마다 100점 만점 */
export type SkillScores = Readonly<Record<Skill, number>>;

/** 비중은 백분율이고 합계는 100이다. */
export type SkillWeights = Readonly<Record<Skill, number>>;

export function calculateTotal(
  scores: SkillScores,
  weights: SkillWeights,
): number {
  const sum = SKILLS.reduce(
    (total, skill) => total + scores[skill] * weights[skill],
    0,
  );
  return Math.round(sum / 100);
}

/** 한 역량의 비중을 바꾸고, 합계가 100이 되도록 나머지를 지금 비율대로 나눈다. */
export function changeWeight(
  weights: SkillWeights,
  changed: Skill,
  value: number,
): SkillWeights {
  const others = SKILLS.filter((skill) => skill !== changed);
  const othersSum = others.reduce((sum, skill) => sum + weights[skill], 0);
  const next = { ...weights, [changed]: value };
  let remaining = 100 - value;
  let remainingSum = othersSum;
  others.forEach((skill, index) => {
    // 나머지가 모두 0이면 비율이 없으므로 똑같이 나눈다.
    const share =
      othersSum === 0
        ? remaining / (others.length - index)
        : remainingSum === 0
          ? 0
          : (remaining * weights[skill]) / remainingSum;
    next[skill] = Math.round(share);
    remaining -= next[skill];
    remainingSum -= weights[skill];
  });
  return next;
}
