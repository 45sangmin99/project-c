import type { Attempt, Trace } from '@project-c/contracts';
import type { TrialExam } from '../assessment/trial-exam';

export type TrialProblem = TrialExam['problems'][number];
export type Resource = TrialProblem['resources'][number];

export const DRAFT = '답안.txt';
export const REFLECTION = '이해도.txt';

export function makeTrace(
  problem: TrialProblem,
  values: Pick<Trace, 'actor' | 'type' | 'input' | 'output'> &
    Partial<Pick<Trace, 'parentId' | 'fileName'>>,
): Trace {
  return {
    id: crypto.randomUUID(),
    problemId: problem.id,
    timestamp: new Date().toISOString(),
    parentId: null,
    fileName: null,
    ...values,
  };
}

export function lastDraft(
  traces: readonly Trace[],
  problem: TrialProblem | undefined,
  fileName: string,
): string {
  return (
    traces.findLast(
      (trace) =>
        trace.problemId === problem?.id &&
        trace.type === 'file-edit' &&
        trace.fileName === fileName,
    )?.output ?? ''
  );
}

export function saveDraft(
  attempt: Attempt,
  problem: TrialProblem,
  fileName: string,
  content: string,
): Attempt {
  if (lastDraft(attempt.traces, problem, fileName) === content) {
    return attempt;
  }
  const submission = attempt.traces.find(
    (trace) => trace.problemId === problem.id && trace.type === 'submission',
  );
  const editableFile = submission ? REFLECTION : DRAFT;
  if (attempt.status !== 'in-progress' || fileName !== editableFile) {
    return attempt;
  }
  const change = makeTrace(problem, {
    actor: 'applicant',
    type: 'file-edit',
    fileName,
    input: fileName === DRAFT ? '답안 편집' : '이해도 답변 편집',
    output: content,
    parentId: submission?.id ?? null,
  });
  return { ...attempt, traces: [...attempt.traces, change] };
}

export function submitWork(
  exam: TrialExam,
  attempt: Attempt,
  expired: boolean,
): Attempt {
  if (attempt.traces.some((trace) => trace.type === 'submission')) {
    return attempt;
  }
  const submissions = exam.problems.map((problem) =>
    makeTrace(problem, {
      actor: expired ? 'system' : 'applicant',
      type: 'submission',
      input: expired ? '시간 종료로 자동 제출' : '답안 제출',
      output: lastDraft(attempt.traces, problem, DRAFT),
      fileName: DRAFT,
    }),
  );
  return { ...attempt, traces: [...attempt.traces, ...submissions] };
}

export function reflectionQuestion(problem: TrialProblem): string {
  const requirement = problem.requirements[0] ?? problem.deliverables[0];
  return `‘${requirement}’에 대해 어떤 근거로 판단했나요? 전제가 달라진다면 무엇을 다시 확인하겠어요?`;
}

export function finishAttempt(exam: TrialExam, attempt: Attempt): Attempt {
  if (attempt.status !== 'in-progress') {
    return attempt;
  }
  const answers = exam.problems.map((problem) => {
    const submission = attempt.traces.find(
      (trace) => trace.problemId === problem.id && trace.type === 'submission',
    );
    if (!submission) {
      throw new Error('답안을 먼저 제출해 주세요.');
    }
    return makeTrace(problem, {
      actor: 'applicant',
      type: 'answer',
      input: reflectionQuestion(problem),
      output: lastDraft(attempt.traces, problem, REFLECTION),
      parentId: submission.id,
    });
  });
  return {
    ...attempt,
    traces: [...attempt.traces, ...answers],
    status: 'grading',
    submittedAt: new Date().toISOString(),
    results: [],
  };
}

export function remainingSeconds(
  exam: TrialExam,
  attempt: Attempt,
  now: number,
): number {
  const ends = Date.parse(attempt.startedAt) + exam.timeLimitMinutes * 60_000;
  return Math.max(0, Math.ceil((ends - now) / 1000));
}

export function inspectLines(resource: Resource): string {
  const rows = resource.content
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  // 빌더의 단순 CSV는 첫 줄이 열 이름이다. 인용 필드가 있는 자료는 행 단위로만 본다.
  if (
    /\.csv$/i.test(resource.name) &&
    rows.length > 1 &&
    !resource.content.includes('"')
  ) {
    const [header, ...data] = rows;
    const column = header.split(',')[0];
    const keys = data.map((row) => row.split(',')[0].trim());
    const unique = new Set(keys).size;
    if (column && keys.every(Boolean)) {
      return `자료 ${data.length}행 · 첫 열 ‘${column}’의 고유 값 ${unique}개 · 반복 ${data.length - unique}건`;
    }
  }
  const repeats = rows.length - new Set(rows).size;
  return `빈 줄 제외 ${rows.length}줄 · 내용이 같은 반복 줄 ${repeats}개`;
}

// 브라우저 안에서만 제공하는 예시 답변. 공개된 문제와 자료만 사용한다.
export function getExampleReply(
  problem: TrialProblem,
  question: string,
): string {
  const terms = question.split(/\s+/).filter((term) => term.length > 1);
  const matched = problem.resources.find((resource) =>
    terms.some(
      (term) => resource.name.includes(term) || resource.content.includes(term),
    ),
  );
  const resource = matched ?? problem.resources[0];
  if (/검증|확인|중복|오류|검사|비교/.test(question) && resource) {
    return `${resource.name}에서 반복 값을 확인했어요. ${inspectLines(resource)}. 같은 값이어도 별도 건일 수 있으니 원본의 구분 기준과 대조해 보세요.`;
  }
  if (/작성|요약|초안|정리|보고|메일/.test(question)) {
    return `${problem.deliverables.join(', ')} 작성 순서로 결론, 자료에서 확인한 근거, 추가 확인이 필요한 가정을 제안합니다. ${problem.requirements.join(' · ')}`.trim();
  }
  const sample =
    resource &&
    resource.content
      .split(/\r?\n/)
      .find((line) => terms.some((term) => line.includes(term)));
  if (sample) {
    return `${resource.name}에 관련 내용이 있어요. “${sample.slice(0, 250)}” 이 문구가 적용되는 조건부터 확인해 보세요.`;
  }
  return `‘${problem.title}’에서 먼저 다음 조건을 확인해 보세요.\n${problem.requirements[0] ?? problem.instructions}\n${resource ? resource.name + '에서 이 조건을 판단할 단서를 찾아보세요.' : '추가로 필요한 자료를 적어 보세요.'}`;
}

export function askAssistant(problem: TrialProblem, question: string): Trace[] {
  const prompt = makeTrace(problem, {
    actor: 'applicant',
    type: 'prompt',
    input: question,
    output: '',
  });
  const response = makeTrace(problem, {
    parentId: prompt.id,
    actor: 'ai',
    type: 'response',
    input: '로컬 예시 응답',
    output: getExampleReply(problem, question),
  });
  return [prompt, response];
}
