import type {
  CriterionResult,
  Expectation,
  Skill,
  Trace,
} from '@project-c/contracts';
import type { ScoredCriterion } from '../assessment/scoring';

export function formatScore(points: number): string {
  return points.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
}

export function formatElapsed(startedAt: string, timestamp: string): string {
  const elapsed = Math.floor(
    (Date.parse(timestamp) - Date.parse(startedAt)) / 1000,
  );
  if (!Number.isFinite(elapsed) || elapsed < 0) {
    return '시간 미확인';
  }
  return [Math.floor(elapsed / 60), elapsed % 60]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

export function meetsCriterion({
  criterion,
  result,
}: ScoredCriterion): boolean {
  return (
    typeof result.rate === 'number' && result.rate >= criterion.minimumPassRate
  );
}

/** 한 행동에 연결된 항목들의 기준 충족 여부를 본다. 보류와 적용 제외는 실패와 구분한다. */
export function analyzeExpectation(
  expectation: Expectation,
  items: readonly ScoredCriterion[],
) {
  const matched = items.filter(({ criterion }) =>
    criterion.expectationIds.includes(expectation.id),
  );
  const applicable = matched.filter(
    ({ result }) => result.rate !== 'not-applicable',
  );
  if (
    matched.length === 0 ||
    applicable.some(({ result }) => result.rate === 'pending')
  ) {
    return { items: applicable, label: '판정 보류' } as const;
  }
  if (applicable.length === 0) {
    return { items: matched, label: '해당 없음' } as const;
  }
  if (applicable.every(meetsCriterion)) {
    return { items: applicable, label: '부합' } as const;
  }
  const hasPoints = applicable.some(
    ({ result }) => typeof result.rate === 'number' && result.rate > 0,
  );
  return {
    items: applicable,
    label: hasPoints ? '부분 부합' : '미부합',
  } as const;
}

export function selectFindings(
  items: readonly ScoredCriterion[],
  focusSkills: readonly Skill[],
) {
  const compared = items.filter(
    ({ result }) => typeof result.rate === 'number',
  );
  const byFocus = (first: ScoredCriterion, second: ScoredCriterion) =>
    Number(focusSkills.includes(second.criterion.skill)) -
    Number(focusSkills.includes(first.criterion.skill));
  const strengths = compared
    .filter(meetsCriterion)
    .sort(
      (first, second) =>
        byFocus(first, second) ||
        Number(second.result.rate) - Number(first.result.rate),
    );
  const gaps = compared
    .filter((item) => !meetsCriterion(item))
    .sort(
      (first, second) =>
        Number(second.criterion.isMandatory) -
          Number(first.criterion.isMandatory) ||
        byFocus(first, second) ||
        Number(first.result.rate) - Number(second.result.rate),
    );
  const pending = items.filter(({ result }) => result.rate === 'pending');
  return {
    strength: strengths.at(0),
    gap: gaps.at(0),
    followUp: pending.at(0) ?? gaps.at(0) ?? strengths.at(0),
  };
}

const QUESTIONS: Record<Skill, string> = {
  설계: '작업을 어떤 순서로 나눴나요? 요구사항이 바뀌면 가장 먼저 무엇을 바꾸시겠어요?',
  결과물:
    '결과물이 요구사항을 지키지 못할 수 있는 예외와 확인 방법을 설명해 주세요.',
  '리소스 활용':
    '어떤 자료와 도구를 선택했고, 같은 자료가 없다면 어떻게 진행하시겠어요?',
  이해도:
    '결과가 그렇게 나온 이유와 조건을 바꿨을 때 달라지는 점을 설명해 주세요.',
  검증: '어떤 가정을 두고 검증했나요? 그 가정이 틀렸다면 어떤 자료를 다시 확인하시겠어요?',
  소통: '상대가 어떤 정보를 필요로 했나요? 판단 근거와 한계를 그 사람에게 다시 설명해 주세요.',
};

export function linkedTraces(
  traces: readonly Trace[],
  items: readonly ScoredCriterion[],
): Trace[] {
  return traces.filter((trace) =>
    items.some(
      (item) =>
        item.problem.id === trace.problemId &&
        item.result.traceIds.includes(trace.id),
    ),
  );
}

export function prepareInterview(
  item: ScoredCriterion,
  evidence: readonly Trace[],
) {
  const { criterion, result } = item;
  const question =
    result.rate === 'pending'
      ? '당시 어떤 자료를 보고 직접 무엇을 결정했나요? 그 판단을 확인할 근거가 있나요?'
      : QUESTIONS[criterion.skill];
  // 지원자가 직접 쓴 요청·답변만 질문에 인용한다. AI 응답이나 도구 출력은 따로 보여준다.
  const excerpt = evidence
    .filter((trace) => trace.actor === 'applicant')
    .map((trace) => {
      if (trace.type === 'prompt') {
        return trace.input.trim();
      }
      if (trace.type === 'answer' || trace.type === 'submission') {
        return trace.output.trim();
      }
      return '';
    })
    .find(Boolean);
  const topic = excerpt
    ? `“${excerpt.length > 80 ? excerpt.slice(0, 80) + '…' : excerpt}”라고 쓰셨습니다.`
    : `‘${criterion.name}’에 관해 여쭤볼게요.`;
  return {
    question: `${topic} ${question}`,
    guide: criterion.scoringGuide,
    reasoning: result.reasoning,
  };
}

export function reviewResults(
  results: readonly CriterionResult[],
  replacement: CriterionResult,
): CriterionResult[] {
  const next = { ...replacement, reasoning: replacement.reasoning.trim() };
  if (!next.reasoning) {
    throw new Error('검토 사유를 입력해 주세요.');
  }
  if (!results.some(({ criterionId }) => criterionId === next.criterionId)) {
    return [...results, next];
  }
  return results.map((result) =>
    result.criterionId === next.criterionId ? next : result,
  );
}

/** 부모 기록이 없거나 다른 문제에 속하면 독립 항목으로 표시한다. 순환한 기록도 한 번씩만 보여준다. */
export function buildTraceTree(traces: readonly Trace[]) {
  const byId = new Map(traces.map((trace) => [trace.id, trace]));
  const children = new Map<string, Trace[]>();
  const roots: Trace[] = [];
  const ordered = [...traces].sort(
    (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp),
  );
  for (const trace of ordered) {
    const parent = trace.parentId ? byId.get(trace.parentId) : undefined;
    if (!parent || parent.problemId !== trace.problemId) {
      roots.push(trace);
      continue;
    }
    const siblings = children.get(parent.id) ?? [];
    siblings.push(trace);
    children.set(parent.id, siblings);
  }
  const visited = new Set<string>();
  const rows: { trace: Trace; depth: number; hasChildren: boolean }[] = [];
  function visit(trace: Trace, depth: number) {
    if (visited.has(trace.id)) {
      return;
    }
    visited.add(trace.id);
    const row = { trace, depth, hasChildren: false };
    rows.push(row);
    for (const child of children.get(trace.id) ?? []) {
      if (!visited.has(child.id)) {
        row.hasChildren = true;
        visit(child, depth + 1);
      }
    }
  }
  for (const trace of [...roots, ...ordered]) {
    visit(trace, 0);
  }
  return rows;
}

export function visibleTraces(
  rows: ReturnType<typeof buildTraceTree>,
  collapsed: ReadonlySet<string>,
): ReturnType<typeof buildTraceTree> {
  let hiddenDepth = Infinity;
  return rows.filter(({ trace, depth }) => {
    if (depth > hiddenDepth) {
      return false;
    }
    hiddenDepth = collapsed.has(trace.id) ? depth : Infinity;
    return true;
  });
}
