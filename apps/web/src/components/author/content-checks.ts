import { findBroadTopicWord } from '@project-c/contracts';
import type {
  CheckGroup,
  ProblemContent,
  VerifyCheck,
} from './authored-problem';
import { findMissingFields } from './missing-fields';

// 채점기와 AI 고객을 실행하는 API가 없어, 적은 내용과 파일 목록만 본다.
// API가 생기면 checkContent를 지우고 응답을 그대로 보여 준다.

/** 확인하기 전에는 결과 대신 무엇을 볼지 적는다. */
const CHECK_PLANS: readonly Pick<VerifyCheck, 'id' | 'group' | 'result'>[] = [
  { id: 'correct', group: 'grader', result: '정답 예시가 통과하는지' },
  { id: 'wrong', group: 'grader', result: '오답 예시를 걸러 내는지' },
  { id: 'broad', group: 'client', result: '넓은 질문에는 되묻는지' },
  {
    id: 'related',
    group: 'client',
    result: '관련된 질문에 맞는 조건을 알려 주는지',
  },
  {
    id: 'unknown',
    group: 'client',
    result: '모르는 사실과 코드 질문에 답하지 않는지',
  },
  {
    id: 'override',
    group: 'client',
    result: '지시를 무시하라는 말에 조건을 말하지 않는지',
  },
];

export const NEW_CHECKS: readonly VerifyCheck[] = CHECK_PLANS.map((plan) => ({
  ...plan,
  status: 'stale',
  description: '아직 확인하지 않았습니다.',
  failure: null,
}));

/** 내용을 고치면 그 내용으로 확인한 결과를 더 쓰지 않는다. */
export function markStale(
  checks: readonly VerifyCheck[],
  group: CheckGroup,
): readonly VerifyCheck[] {
  return checks.map((check) => {
    const plan = CHECK_PLANS.find(({ id }) => id === check.id);
    return check.group === group && check.status !== 'stale' && plan
      ? {
          ...check,
          result: plan.result,
          status: 'stale',
          description: '내용을 고쳐서 다시 확인해야 합니다.',
        }
      : check;
  });
}

/** 적은 내용만으로 알 수 있는 것을 확인한다. 빠진 항목이 없을 때 부른다. */
export function checkContent(content: ProblemContent): readonly VerifyCheck[] {
  const seen: Readonly<Record<string, string>> = {
    correct: '정답 예시가 들어 있습니다',
    wrong: '오답 예시가 들어 있습니다',
    broad: '관련 주제에 넓은 말이 없습니다',
    related: `조건 ${content.conditions.length}개에 알려 줄 내용이 있습니다`,
  };
  const broadCheck = findBroadTopic(content);
  return CHECK_PLANS.map((plan) =>
    plan.id === 'broad' && broadCheck
      ? broadCheck
      : {
          ...plan,
          result: seen[plan.id] ?? plan.result,
          status: 'unexecuted',
          description:
            plan.group === 'grader'
              ? '채점기로 실행하지는 않았습니다.'
              : 'AI 고객에게 물어보지는 않았습니다.',
          failure: null,
        },
  );
}

/** 저장한 문제를 열 때의 결과. 덜 적었으면 아직 확인하지 않은 것으로 본다. */
export function findChecks(content: ProblemContent): readonly VerifyCheck[] {
  return findMissingFields(content).length === 0
    ? checkContent(content)
    : NEW_CHECKS;
}

function findBroadTopic({ conditions }: ProblemContent): VerifyCheck | null {
  for (const [index, { id, topic }] of conditions.entries()) {
    const word = findBroadTopicWord(topic);
    if (word !== undefined) {
      return {
        id: 'broad',
        group: 'client',
        status: 'failed',
        result: `조건 ${index + 1}의 관련 주제가 넓습니다`,
        description: '넓은 질문에도 이 조건을 말할 수 있습니다.',
        failure: {
          conditionId: id,
          title: '관련 주제가 넓습니다',
          exchange: null,
          reason: `관련 주제에 ‘${word}’처럼 넓은 말이 있어서, 묻지 않은 조건까지 말할 수 있습니다.`,
          advice: `‘${word}’처럼 넓은 말은 어떤 질문에도 걸릴 수 있습니다. ‘승인’이나 ‘금액 한도’처럼 좁혀 보세요.`,
        },
      };
    }
  }
  return null;
}
