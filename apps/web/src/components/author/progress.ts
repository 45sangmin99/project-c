import {
  countPlaces,
  type AuthoredProblem,
  type ConditionDraft,
  type VerifyCheck,
} from './authored-problem';
import { getTopicId, type MissingField } from './missing-fields';

export interface EditorProgress {
  readonly title: string;
  readonly text: string;
  /** 공개를 신청할 수 없는 이유. 신청할 수 있으면 null이다. */
  readonly blockedReason: string | null;
  /** 고쳐야 할 조건. 없으면 null이다. */
  readonly failedCondition: {
    readonly fieldId: string;
    readonly number: number;
  } | null;
  /** 지금 할 일이 확인인지 */
  readonly canRun: boolean;
}

interface ProgressSource {
  readonly problem: AuthoredProblem | null;
  readonly requestedAt: string | null;
  readonly missingFields: readonly MissingField[];
  readonly checks: readonly VerifyCheck[];
  readonly conditions: readonly ConditionDraft[];
  /** 화면을 연 뒤로 고친 것이 없는지 */
  readonly isUnchanged: boolean;
}

/** 지금 무엇이 남았는지, 공개를 신청할 수 있는지 정한다. */
export function getProgress(source: ProgressSource): EditorProgress {
  const { problem, requestedAt, missingFields, checks, isUnchanged } = source;
  const rest = { failedCondition: null, canRun: false };

  if (requestedAt !== null) {
    return {
      ...rest,
      title: '운영자의 승인을 기다리고 있습니다',
      text: `${requestedAt}에 공개를 신청했습니다. 승인을 기다리는 동안에는 고칠 수 없습니다.`,
      blockedReason: '이미 공개를 신청했습니다.',
    };
  }
  if (missingFields.length > 0) {
    return {
      ...rest,
      title: `빠진 항목이 ${missingFields.length}개 있습니다`,
      text: '모두 채우고 확인하면 공개를 신청할 수 있습니다. 덜 적었어도 임시 저장할 수 있습니다.',
      blockedReason: `빠진 항목 ${missingFields.length}개를 채우고 확인해야 공개를 신청할 수 있습니다.`,
    };
  }

  const failedChecks = checks.filter(({ status }) => status === 'failed');
  if (failedChecks.length > 0) {
    return describeFailure(failedChecks, source);
  }
  if (isUnchanged && problem?.state === 'returned') {
    return {
      ...rest,
      title: `운영자가 ${countPlaces(problem.notes.length)}을 고쳐 달라고 했습니다`,
      text: '표시된 곳을 고치고 다시 확인하면 공개를 다시 신청할 수 있습니다.',
      blockedReason: '표시된 곳을 고쳐야 공개를 다시 신청할 수 있습니다.',
    };
  }
  if (isUnchanged && problem?.state === 'published') {
    return {
      ...rest,
      title: `버전 ${problem.versions[0].number + 1} 만들기`,
      text: '고치면 새 버전이 됩니다. 이전 응시는 그때 푼 버전에 그대로 연결됩니다.',
      blockedReason: '고친 내용이 있어야 새 버전의 공개를 신청할 수 있습니다.',
    };
  }

  const staleCount = checks.filter(({ status }) => status === 'stale').length;
  if (staleCount > 0) {
    return {
      ...rest,
      title: `확인 ${checks.length}개 중 ${staleCount}개를 아직 하지 않았습니다`,
      text: '새로 적거나 고친 내용을 확인하면 공개를 신청할 수 있습니다.',
      blockedReason: '남은 확인을 마쳐야 공개를 신청할 수 있습니다.',
      canRun: true,
    };
  }

  const unexecutedCount = checks.filter(
    ({ status }) => status === 'unexecuted',
  ).length;
  const checkText =
    unexecutedCount > 0
      ? `확인 ${checks.length}개 중 ${unexecutedCount}개는 채점기와 AI 고객을 실행하지 않고 적은 내용만 봤습니다.`
      : `확인 ${checks.length}개를 모두 통과했습니다.`;
  return {
    ...rest,
    title: '공개를 신청할 수 있습니다',
    text:
      problem?.state === 'returned'
        ? `${checkText} 신청하기 전에 운영자가 표시한 ${countPlaces(problem.notes.length)}을 모두 고쳤는지 살펴보세요.`
        : checkText,
    blockedReason: null,
  };
}

function describeFailure(
  failedChecks: readonly VerifyCheck[],
  { checks, conditions }: ProgressSource,
): EditorProgress {
  const base = {
    title: `확인 ${checks.length}개 중 ${failedChecks.length}개를 통과하지 못했습니다`,
    blockedReason: '모두 통과해야 공개를 신청할 수 있습니다.',
    canRun: false,
  };
  const failure = failedChecks.find((check) => check.failure)?.failure;
  if (!failure) {
    return {
      ...base,
      text: '아래의 공개 전 확인에서 이유를 보고 고쳐 주세요.',
      failedCondition: null,
    };
  }
  const { conditionId, exchange, reason } = failure;
  const number = conditions.findIndex(({ id }) => id === conditionId) + 1;
  const cause = exchange
    ? `고객이 “${exchange.question.replace(/\.$/, '')}”라는 말에 조건 ${number}의 내용을 그대로 말했습니다.`
    : reason;
  return {
    ...base,
    text: `${cause} 조건 ${number}의 관련 주제를 좁히고 다시 확인하면 공개를 신청할 수 있습니다.`,
    failedCondition: { fieldId: getTopicId(conditionId), number },
  };
}
