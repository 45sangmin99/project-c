import { SKILLS, type Skill } from '../report/skills';
import type { ApplicantPair } from './applicant-result';

export interface SkillDifference {
  readonly skill: Skill;
  readonly points: number;
}

/** 차이가 큰 역량이 앞에 온다. 같으면 점수 차트의 순서를 따른다. */
export function rankDifferences([
  first,
  second,
]: ApplicantPair): readonly SkillDifference[] {
  return SKILLS.map((skill) => ({
    skill,
    points: Math.abs(first.scores[skill] - second.scores[skill]),
  })).sort((a, b) => b.points - a.points);
}
