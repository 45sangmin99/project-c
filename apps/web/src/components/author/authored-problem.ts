import type { PROBLEM_TIME_LIMITS, ReviewNote } from '@project-c/contracts';
import type { Difficulty } from '../problems/problem';

export type TimeLimit = (typeof PROBLEM_TIME_LIMITS)[number];

export interface ConditionDraft {
  /** 문제 안에서 겹치지 않는 번호. 지워도 다른 조건의 번호는 바뀌지 않는다. */
  readonly id: number;
  readonly topic: string;
  /** 고객이 관련 질문을 받았을 때만 알려 줄 내용 */
  readonly answer: string;
}

export interface StarterFile {
  readonly uploadId?: string;
  readonly size?: number;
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
  readonly allowedModels?: readonly string[];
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
  /** 돌려받은 뒤에 고쳐서 저장했는지 */
  readonly hasEdits: boolean;
  readonly notes: readonly ReviewNote[];
}

export interface WaitingProblem extends AuthoredProblemBase {
  readonly state: 'waiting';
  readonly requestedAt: string;
}

/** 승인 결과와 자료 검증 후의 공개 상태는 따로 조회한다. */
export interface ApprovedProblem extends AuthoredProblemBase {
  readonly state: 'approved';
  readonly approvedAt: string;
}

export type AuthoredProblem =
  DraftProblem | ReturnedProblem | WaitingProblem | ApprovedProblem;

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

/** 덜 적은 초안은 이름이 없을 수 있다. */
export function getTitle({
  content,
}: Pick<AuthoredProblem, 'content'>): string {
  return content.title.trim() || '이름 없는 문제';
}
