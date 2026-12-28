import type { PracticeManifest } from '../../lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';

/** 난이도가 명시된 문제에 쓰는 값. */
export const DIFFICULTIES = ['쉬움', '보통', '어려움'] as const;

export type Difficulty = (typeof DIFFICULTIES)[number];

export interface ProblemSummary {
  readonly id: string;
  readonly title: string;
  /** 고객이 처음 건넨 말 */
  readonly request: string;
  readonly client: string;
  readonly state: AttemptState;
  readonly difficulty: Difficulty;
  readonly timeLimitMinutes: number;
  /** 100점 만점. 채점을 마친 응시가 없으면 null이다. */
  readonly averageScore: number | null;
}

export interface ProblemRecommendation {
  readonly problem: ProblemSummary;
  readonly reason: string;
}

export interface ProblemMaterial {
  readonly path: string;
  readonly description: string;
  readonly text?: string;
  readonly editable?: boolean;
}

interface ProblemResources {
  readonly job: string;
  /** 작업 공간에 넣어 주는 자료. 숨긴 조건은 여기에도 적지 않는다. */
  readonly materials: readonly ProblemMaterial[];
}

export interface SampleProblem extends ProblemSummary, ProblemResources {
  readonly practice?: undefined;
}

interface PracticeProblem
  extends
    Omit<ProblemSummary, 'difficulty' | 'timeLimitMinutes'>,
    ProblemResources {
  readonly difficulty?: Difficulty;
  readonly timeLimitMinutes: number | null;
  readonly practice: PracticeManifest;
}

export type ProblemDetails = SampleProblem | PracticeProblem;
