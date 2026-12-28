import type {
  Assessment,
  Attempt,
  CriterionResult,
  Skill,
  Trace,
} from '@project-c/contracts';
import { suggestAssessment } from '../builder/local-planner';

export function blankAssessment(id: string, now: Date): Assessment {
  const deadline = new Date(now);
  deadline.setDate(deadline.getDate() + 14);
  return {
    id,
    version: 1,
    status: 'draft',
    step: 1,
    title: '',
    jobRole: '',
    idealCandidate: '',
    focusSkills: [],
    expectations: [],
    problems: [],
    applicants: [],
    weights: {
      설계: 17,
      결과물: 17,
      '리소스 활용': 17,
      이해도: 17,
      검증: 16,
      소통: 16,
    },
    deadline: localDay(deadline),
    timeLimitMinutes: 60,
    updatedAt: now.toISOString(),
  };
}

export function localDay(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function createExample(now: Date): Assessment {
  const draft = suggestAssessment({
    ...blankAssessment('sample-marketing', now),
    title: '퍼포먼스 마케터 실무 평가',
    jobRole: '퍼포먼스 마케터',
    idealCandidate:
      'AI의 수치를 원본과 대조하고 예산을 변경한 근거를 다른 팀에 설명하는 사람',
  });
  return {
    ...draft,
    step: 4,
    status: 'open',
    updatedAt: new Date(now.getTime() - 3600000).toISOString(),
    applicants: ['정승수', '박하늘', '김은재', '송지원', '조이안'].map(
      (name, index) => ({ id: 'example-' + index, name }),
    ),
  };
}

export function exampleAttempts(exam: Assessment): Attempt[] {
  const problem = exam.problems[0];
  const start = Date.parse(exam.updatedAt) - 51 * 60000;
  const time = (seconds: number) =>
    new Date(start + seconds * 1000).toISOString();
  function trace(
    id: string,
    parentId: string | null,
    second: number,
    actor: Trace['actor'],
    type: Trace['type'],
    input: string,
    output: string,
    fileName: string | null = null,
  ): Trace {
    return {
      id,
      problemId: problem.id,
      parentId,
      timestamp: time(second),
      actor,
      type,
      input,
      output,
      fileName,
    };
  }
  const traces = [
    trace(
      'source',
      null,
      240,
      'applicant',
      'file-read',
      '주문 내역 확인',
      problem.resources[0].content,
      problem.resources[0].name,
    ),
    trace(
      'plan',
      null,
      1070,
      'applicant',
      'prompt',
      '목표는 광고비 재배분이야. 먼저 채널별 전환을 집계해 줘.',
      '',
    ),
    trace(
      'first',
      'plan',
      1090,
      'ai',
      'response',
      '',
      '전체 전환은 128건입니다.',
    ),
    trace(
      'verify',
      null,
      1182,
      'applicant',
      'prompt',
      '주문 ID별로 묶어서 원본과 대조해 줘. 중복을 제외한 전환 수가 어떻게 달라져?',
      '',
    ),
    trace(
      'count',
      'verify',
      1230,
      'tool',
      'execution',
      '고유 주문 ID 집계',
      '128행 중 고유 ID 120개, 중복 8건',
      problem.resources[0].name,
    ),
    trace(
      'fix',
      'verify',
      1325,
      'applicant',
      'file-edit',
      '전환 128건',
      '주문 ID 재전송 8건 제외 후 전환 120건',
      '성과표',
    ),
    trace(
      'final',
      null,
      3060,
      'applicant',
      'submission',
      '영업팀에 보낼 제안',
      '전환 120건입니다. 검색 600만 원, 소셜 400만 원으로 총예산 1,000만 원을 유지합니다.',
      '예산안',
    ),
    trace(
      'why',
      'final',
      3100,
      'applicant',
      'answer',
      '판단의 전제와 한계는 무엇인가요?',
      '동일 주문 번호는 재전송이라는 지침을 적용했습니다. 다른 전환이 인정된다면 집계 단위를 다시 확인하겠습니다.',
    ),
  ];
  const judgments: Record<Skill, [CriterionResult['rate'], string, string[]]> =
    {
      설계: [
        75,
        '전환 집계를 먼저 요청했지만 검증 계획은 처음에 밝히지 않았습니다.',
        ['plan'],
      ],
      결과물: [
        100,
        '전환 수와 채널별 예산 합계가 모두 맞습니다.',
        ['count', 'final'],
      ],
      '리소스 활용': [
        75,
        '주문 자료를 확인하고 ID별 집계를 도구에 맡겼습니다.',
        ['source', 'verify', 'count'],
      ],
      이해도: [100, '집계 전제와 전제가 바뀌는 경우를 설명했습니다.', ['why']],
      검증: [
        100,
        '중복 집계 가능성을 발견해 주문 ID를 대조하고 전환 수를 128건에서 120건으로 수정했습니다.',
        ['verify', 'count', 'fix'],
      ],
      소통: [
        25,
        '배분 비율은 제시했지만 전환 수 변경이 배분 결정에 미친 영향은 설명하지 않았습니다.',
        ['final'],
      ],
    };
  const results = problem.criteria.map(({ id, skill }) => {
    const [rate, reasoning, traceIds] = judgments[skill];
    return { criterionId: id, rate, reasoning, traceIds };
  });
  const base: Attempt = {
    id: 'sample-complete',
    assessmentId: exam.id,
    assessmentVersion: exam.version,
    applicantId: exam.applicants[0].id,
    startedAt: time(0),
    submittedAt: time(3060),
    status: 'completed',
    traces,
    results,
  };
  return [
    base,
    {
      ...base,
      id: 'sample-pending',
      applicantId: exam.applicants[1].id,
      status: 'pending',
      traces: traces.filter((t) => t.id === 'plan' || t.id === 'final'),
      results: results.map((r) => ({
        ...r,
        rate: 'pending',
        reasoning:
          '도구 실행 기록과 제출 전 수정 기록이 누락돼 원본 대조가 필요합니다.',
        traceIds: ['final'],
      })),
    },
  ];
}
