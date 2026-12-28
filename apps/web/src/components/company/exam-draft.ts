import type { AgentTool } from '../attempt/tool-picker';
import type { SkillWeights } from '../report/skills';

/** 도구마다 고를 수 있는 모델. 맨 앞의 모델을 처음에 골라 둔다. */
export type ModelOptions = Readonly<
  Record<AgentTool, readonly [string, ...string[]]>
>;

/** 시험을 만들 때 정하는 것. 아직 정하지 않은 값은 null이거나 비어 있다. */
export interface ExamValues {
  readonly name: string;
  readonly problemId: string | null;
  readonly models: Readonly<Record<AgentTool, string>>;
  /** YYYY-MM-DD */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly weights: SkillWeights;
  readonly isProctored: boolean;
  readonly applicantNames: readonly string[];
}

export interface ExamDraft {
  readonly id: string;
  readonly values: ExamValues;
  /** YYYY-MM-DD */
  readonly savedOn: string;
  readonly savedBy: string;
}

export type ExamField = 'name' | 'problem' | 'period' | 'applicants';

export const FIELD_NAMES: Readonly<Record<ExamField, string>> = {
  name: '시험 이름',
  problem: '문제',
  period: '응시 기간',
  applicants: '지원자',
};

export type ExamIssues = Readonly<Partial<Record<ExamField, string>>>;

/** 처음에는 여섯 역량의 비중이 같다. 100이 나누어떨어지지 않아 1%씩 차이가 난다. */
const DEFAULT_WEIGHTS: SkillWeights = {
  설계: 17,
  결과물: 17,
  '리소스 활용': 17,
  이해도: 17,
  검증: 16,
  소통: 16,
};

export function createExamValues(modelOptions: ModelOptions): ExamValues {
  return {
    name: '',
    problemId: null,
    models: {
      'claude-code': modelOptions['claude-code'][0],
      codex: modelOptions.codex[0],
    },
    startsOn: null,
    endsOn: null,
    weights: DEFAULT_WEIGHTS,
    isProctored: true,
    applicantNames: [],
  };
}

/** 시험을 만들기 전에 채우거나 고쳐야 할 것을 화면에 나오는 순서로 찾는다. */
export function findExamIssues(values: ExamValues, today: string): ExamIssues {
  const periodIssue = findPeriodIssue(values, today);
  return {
    ...(values.name.trim() === '' && { name: '시험 이름을 적어 주세요.' }),
    ...(values.problemId === null && {
      problem: '지원자가 풀 문제를 하나 골라 주세요.',
    }),
    ...(periodIssue && { period: periodIssue }),
    ...(values.applicantNames.length === 0 && {
      applicants: '지원자를 한 명 이상 추가해 주세요.',
    }),
  };
}

function findPeriodIssue(
  { startsOn, endsOn }: ExamValues,
  today: string,
): string | null {
  if (!startsOn || !endsOn) {
    return startsOn || endsOn
      ? `${startsOn ? '마감일' : '시작일'}을 골라 주세요.`
      : '시작일과 마감일을 골라 주세요.';
  }
  // YYYY-MM-DD는 글자 순서가 날짜 순서와 같다.
  if (startsOn < today) {
    return '시작일이 이미 지났습니다. 오늘이나 그 뒤의 날을 골라 주세요.';
  }
  return endsOn < startsOn
    ? '마감일이 시작일보다 빠릅니다. 마감일을 다시 골라 주세요.'
    : null;
}
