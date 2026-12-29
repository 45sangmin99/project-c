import type {
  Assessment,
  Attempt,
  Criterion,
  CriterionResult,
  GeneratedProblem,
  Trace,
} from './assessment.js';
import { RATES } from './assessment.js';
import { scoreAssessment } from './assessment-scoring.js';

function normalize(text: string): string {
  return text.toLowerCase().replace(/[\s,]/g, '');
}

// ‘128건’의 끝부분이 ‘8건’으로 집계되지 않도록 숫자의 경계를 확인한다.
function includesValue(source: string, value: string): boolean {
  const token = normalize(value);
  if (!token) {
    return false;
  }
  for (
    let at = source.indexOf(token);
    at >= 0;
    at = source.indexOf(token, at + 1)
  ) {
    const left = source[at - 1] ?? '';
    const right = source[at + token.length] ?? '';
    if (
      (/^\d/.test(token) && /[\d.]/.test(left)) ||
      (/\d$/.test(token) && /\d/.test(right))
    ) {
      continue;
    }
    return true;
  }
  return false;
}

interface Check {
  readonly label: string;
  readonly hit: boolean;
}

function evaluateCriterion(
  problem: GeneratedProblem,
  criterion: Criterion,
  logs: readonly Trace[],
): CriterionResult {
  const rows = logs.filter((t) => t.problemId === problem.id);
  const submission = rows.findLast((t) => t.type === 'submission');
  const submitted = submission?.output.trim() ?? '';
  const answer = rows.findLast(
    (t) => t.type === 'answer' && t.actor === 'applicant',
  );
  const prompts = rows.filter(
    (t) => t.type === 'prompt' && t.actor === 'applicant',
  );
  const reads = rows.filter((t) => t.type === 'file-read');
  const checks = rows.filter(
    (t) => t.type === 'execution' || t.type === 'tool-call',
  );
  const requests = prompts.map((t) => t.input).join('\n');
  const context = [requests, submitted].join('\n');
  const explanation = answer?.output.trim() ?? '';
  const make = (
    rate: CriterionResult['rate'],
    reasoning: string,
    evidence: readonly (Trace | undefined)[],
  ): CriterionResult => ({
    criterionId: criterion.id,
    rate,
    reasoning,
    traceIds: [...new Set(evidence.flatMap((row) => (row ? [row.id] : [])))],
  });
  const assess = (
    conditions: readonly Check[],
    evidence: readonly (Trace | undefined)[],
  ) => {
    const found = conditions
      .filter((check) => check.hit)
      .map((check) => check.label);
    const missing = conditions
      .filter((check) => !check.hit)
      .map((check) => check.label);
    const reason = [
      found.length ? '확인한 단서 · ' + found.join(', ') : '',
      missing.length ? '추가 확인 · ' + missing.join(', ') : '',
    ]
      .filter(Boolean)
      .join('\n');
    return make(RATES[found.length], reason, evidence);
  };
  if (!submission) {
    return make('pending', '제출 기록이 없어 확인이 필요합니다.', []);
  }
  if (criterion.gate === 'functional') {
    if (!submitted) {
      return make(0, '제출한 답안이 비어 있습니다.', [submission]);
    }
    if (!problem.checks) {
      return make(
        'pending',
        '자동 대조 기준이 없어 제출물을 직접 확인해야 합니다.',
        [submission],
      );
    }
    const source = normalize(submitted);
    return assess(
      problem.checks.map(({ label, alternatives }) => ({
        label,
        hit: alternatives.some((token) => includesValue(source, token)),
      })),
      [submission],
    );
  }
  // 로컬 모의 채점은 지원자 본인의 발화와 작업만 근거로 삼는다. AI 응답은 제외한다.
  switch (criterion.skill) {
    case '이해도':
      if (!answer) {
        return make('pending', '제출 후 질문에 대한 응답 기록이 없습니다.', []);
      }
      return assess(
        [
          { label: '판단 내용', hit: !!explanation },
          {
            label: '판단 근거',
            hit: /근거|원본|기준|때문|비교|따라/.test(explanation),
          },
          {
            label: '한계',
            hit: /한계|어렵|오류|누락|부족|위험|예외/.test(explanation),
          },
          {
            label: '가정 변경',
            hit: /만약|라면|다면|변경|달라|경우/.test(explanation),
          },
        ],
        [answer],
      );
    case '소통':
      return assess(
        [
          {
            label: '수신자',
            hit: /안녕|님|담당자|여러분|팀|고객/.test(submitted),
          },
          {
            label: '결정 전달',
            hit: /변경|수정|배분|결정|제안|요청|안내/.test(submitted),
          },
          {
            label: '이유',
            hit: /근거|때문|기준|따라|이유|고려/.test(submitted),
          },
          {
            label: '후속 조치',
            hit: /이후|확인|다음|검토|추가|예정|부탁/.test(submitted),
          },
        ],
        [submission],
      );
    case '리소스 활용':
      return assess(
        [
          { label: '자료 열람', hit: reads.length > 0 },
          {
            label: '출처 언급',
            hit: /원본|자료|보고서|파일|csv/i.test(context),
          },
          { label: '도구 사용', hit: !!(prompts.length || checks.length) },
          { label: '결과 인용', hit: /건|합계|분석|결과|%/.test(submitted) },
        ],
        [...reads, ...prompts, ...checks, submission],
      );
    case '검증':
      return assess(
        [
          { label: '검증 기준', hit: /기준|주문|고유|조건|규칙/.test(context) },
          {
            label: '원본 대조',
            hit: checks.length > 0 || /원본|대조|비교|재계산/.test(context),
          },
          {
            label: '불일치',
            hit: /오류|틀|다르|중복|불일치|초과|누락/.test(context),
          },
          {
            label: '재확인',
            hit: /재검|다시|재확인|수정 후|재계산/.test(context),
          },
        ],
        [...prompts, ...checks, submission],
      );
    case '설계':
      return assess(
        [
          { label: '목표 설정', hit: /목표|계획|목적|분석|제안/.test(context) },
          {
            label: '제약 확인',
            hit: /시간|한도|제한|제약|예산|조건|기한/.test(context),
          },
          {
            label: '작업 순서',
            hit: /이후|먼저|다음|우선|순서|단계|→/.test(context),
          },
          { label: '검증 계획', hit: /확인|검증|대조|점검|비교/.test(context) },
        ],
        [...prompts, submission],
      );
    case '결과물':
      return make('pending', '완성도는 담당자의 검토가 필요합니다.', [
        submission,
      ]);
  }
}

export function gradeTrial(assessment: Assessment, attempt: Attempt): Attempt {
  const results = assessment.problems.flatMap((problem) =>
    problem.criteria.map((criterion) =>
      evaluateCriterion(problem, criterion, attempt.traces),
    ),
  );
  return {
    ...attempt,
    results,
    status: scoreAssessment(assessment, results).pending
      ? 'pending'
      : 'completed',
  };
}
