import type { Difficulty } from '../problems/problem';

export const TIME_LIMITS = [60, 90, 120] as const;

export type TimeLimit = (typeof TIME_LIMITS)[number];

export interface ConditionDraft {
  /** 문제 안에서 겹치지 않는 번호. 지워도 다른 조건의 번호는 바뀌지 않는다. */
  readonly id: number;
  readonly topic: string;
  /** 고객이 관련 질문을 받았을 때만 알려 줄 내용 */
  readonly answer: string;
}

export interface StarterFile {
  readonly path: string;
  readonly description: string;
}

/** data는 채점용 데이터, correct와 wrong은 채점기를 확인할 예시다. */
export type HiddenFileKind = 'data' | 'correct' | 'wrong';

export interface HiddenFile extends StarterFile {
  readonly kind: HiddenFileKind;
}

export interface ProblemContent {
  readonly title: string;
  readonly client: string;
  readonly scene: string;
  readonly request: string;
  /** 아직 고르지 않았으면 null이다. */
  readonly timeLimitMinutes: TimeLimit | null;
  readonly difficulty: Difficulty | null;
  readonly conditions: readonly ConditionDraft[];
  readonly starterFiles: readonly StarterFile[];
  readonly hiddenFiles: readonly HiddenFile[];
}

export const EMPTY_CONTENT: ProblemContent = {
  title: '',
  client: '',
  scene: '',
  request: '',
  timeLimitMinutes: null,
  difficulty: null,
  conditions: [],
  starterFiles: [],
  hiddenFiles: [],
};

/** 운영자가 고쳐 달라고 표시한 곳 */
export interface ReviewNote {
  readonly id: string;
  /** 표시한 곳의 이름. 예: 의뢰 */
  readonly place: string;
  /** 표시한 곳의 글을 순서대로 나눈 것. 문장이면 quote, 표의 열 이름이면 columns다. */
  readonly kind: 'quote' | 'columns';
  readonly parts: readonly {
    readonly text: string;
    readonly isMarked: boolean;
  }[];
  readonly ask: string;
  readonly reason: string;
}

export interface ProblemVersion {
  readonly number: number;
  readonly publishedAt: string;
  readonly attemptCount: number;
}

/** 응시 수가 적어 계산할 수 없는 값은 null이다. */
export interface PublishedStats {
  readonly completedCount: number | null;
  /** 5점 만점 */
  readonly averageRating: number | null;
  readonly discrimination: number | null;
  readonly gradingStability: number | null;
}

interface AuthoredProblemBase {
  readonly id: string;
  readonly content: ProblemContent;
  readonly checks: readonly VerifyCheck[];
}

export interface DraftProblem extends AuthoredProblemBase {
  readonly state: 'draft';
  readonly savedAt: string;
}

export interface ReturnedProblem extends AuthoredProblemBase {
  readonly state: 'returned';
  readonly returnedAt: string;
  readonly notes: readonly ReviewNote[];
}

export interface WaitingProblem extends AuthoredProblemBase {
  readonly state: 'waiting';
  readonly requestedAt: string;
}

export interface PublishedProblem extends AuthoredProblemBase {
  readonly state: 'published';
  /** 최근 버전이 맨 앞에 온다. */
  readonly versions: readonly ProblemVersion[];
  readonly stats: PublishedStats;
}

export type AuthoredProblem =
  DraftProblem | ReturnedProblem | WaitingProblem | PublishedProblem;

/**
 * unexecuted는 적은 내용만 보고 채점기나 AI 고객은 실행하지 않은 상태,
 * stale은 확인한 적이 없거나 확인한 뒤에 내용을 고친 상태다.
 */
export type CheckStatus = 'passed' | 'failed' | 'unexecuted' | 'stale';

export type CheckGroup = 'grader' | 'client';

export interface CheckFailure {
  readonly conditionId: number;
  readonly title: string;
  /** AI 고객에게 실제로 물어본 기록. 묻지 않았으면 null이다. */
  readonly exchange: {
    readonly question: string;
    readonly expected: string;
    readonly actual: string;
  } | null;
  /** 이유를 짧게 적은 말. 목록에서 쓴다. */
  readonly reason: string;
  readonly advice: string;
}

export interface VerifyCheck {
  readonly id: string;
  readonly group: CheckGroup;
  readonly status: CheckStatus;
  /** 실제로 일어난 일. 예: 오답 예시 3개를 모두 걸러 냈습니다 */
  readonly result: string;
  readonly description: string;
  readonly failure: CheckFailure | null;
}

const COUNT_WORDS = ['한', '두', '세', '네', '다섯'];

/** 예: 2 → 두 곳 */
export function countPlaces(count: number): string {
  return `${COUNT_WORDS[count - 1] ?? count} 곳`;
}
