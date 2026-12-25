import { z } from 'zod';
import { GOALS, PROBLEMS, type Goal, type Problem } from './catalog';
import { findGoals } from './search';

const criterionSchema = z.object({
  name: z.string(),
  goal: z.enum(GOALS),
  points: z.number().int().min(1).max(100),
  basic: z.string(),
  strong: z.string(),
});
export type Criterion = z.infer<typeof criterionSchema>;
export const examSchema = z.object({
  role: z.string(),
  experience: z.string(),
  expectation: z.string(),
  criteria: z.array(criterionSchema).min(1),
  time: z.number(),
  level: z.string(),
  ids: z.array(z.string()),
});
export type Exam = z.infer<typeof examSchema>;
export const savedExamsSchema = z.array(examSchema);
export const EXAMPLE: Exam = {
  role: '프론트엔드 개발자',
  experience: '주니어',
  expectation:
    'AI가 작성한 코드의 오류를 찾고, 반례를 통해 수정 결과를 검증하는 개발자',
  criteria: [],
  time: 90,
  level: '',
  ids: [],
};
const SIGNALS: Record<Goal, string[]> = {
  '프롬프트 설계': ['입력 조건 설계', '출력 형식 지정', '예외 입력 대응'],
  '코드 검증': ['반례로 오류 재현', '결함 수정', '수정 결과 재검증'],
  '데이터 분석': ['핵심 지표 정의', '수치 비교와 해석', '가설 검증'],
  '문제 정의': ['요구사항 수집', '범위 구체화', '수용 기준 정의'],
  자동화: ['과제 분해', '실행 순서 설계', '실패 시 복구'],
  알고리즘: ['자료구조 선택', '복잡도 분석', '경계 조건 확인'],
};
export function buildCriteria(exam: Exam): Criterion[] {
  const goals = findGoals(exam.expectation);
  if (!goals.length) {
    goals.push(findGoals(exam.role)[0] ?? '문제 정의');
  }
  return [40, 30, 30].map((points, index) => {
    const goal = goals[index % goals.length];
    const name = SIGNALS[goal][index];
    return {
      goal,
      name,
      points,
      basic: name + ' 방법을 제시한다.',
      strong:
        name +
        ' 근거를 제시하고 ' +
        (exam.experience === '시니어'
          ? '대안과 한계를 비교한다.'
          : '구체적인 사례로 확인한다.'),
    };
  });
}
export function isValidRubric(criteria: Criterion[]): boolean {
  return (
    criteria.every(
      (row) =>
        criterionSchema.safeParse(row).success &&
        [row.name, row.basic, row.strong].every((text) => text.trim()),
    ) && criteria.reduce((sum, row) => sum + row.points, 0) === 100
  );
}
export function recommendExam(exam: Exam): Problem[] {
  const weight = (problem: Problem) =>
    exam.criteria.reduce(
      (sum, row) => sum + (row.goal === problem.goal ? row.points : 0),
      0,
    );
  return PROBLEMS.filter(
    (problem) =>
      weight(problem) > 0 &&
      problem.minutes <= exam.time &&
      (!exam.level || problem.level === exam.level),
  ).sort((a, b) => weight(b) - weight(a) || a.minutes - b.minutes);
}
const FOLLOW_UPS: Record<Goal, string> = {
  '프롬프트 설계':
    '입력에 예상치 못한 지시가 섞여도 출력 형식을 유지하려면 어떻게 하시겠어요?',
  '코드 검증':
    '이 코드가 다시 실패할 수 있는 경계값을 하나 더 고르고, 예상 결과를 설명해 주세요.',
  '데이터 분석':
    '지금 결론과 반대되는 가설을 확인하려면 어떤 데이터를 추가로 살펴보시겠어요?',
  '문제 정의':
    '이해관계자마다 기대가 다르다면 어떤 질문으로 성공 기준을 합의하시겠어요?',
  자동화:
    '처리 도중에 실패한 작업을 중복 없이 다시 시작하려면 어떻게 하시겠어요?',
  알고리즘: '입력이 열 배로 늘어나면 어느 부분에서 병목이 생길까요?',
};

export function getInterview(
  criterion: Criterion,
  answer: string,
): { quote: string; question: string } {
  const words = criterion.name.split(/\s+/).filter((word) => word.length > 1);
  const lines = answer
    .split(/[\n.!?]/)
    .map((line) => line.trim())
    .filter(Boolean);
  const quote =
    lines.find((line) => words.some((word) => line.includes(word))) ??
    lines[0] ??
    '';
  return {
    quote,
    question:
      '“' +
      quote.slice(0, 90) +
      '”라고 답하셨습니다. 이 선택이 ' +
      criterion.name +
      '에 적절한지 어떻게 확인하셨나요? ' +
      FOLLOW_UPS[criterion.goal],
  };
}
