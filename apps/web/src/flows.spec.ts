import { expect, test } from 'vitest';
import { PROBLEMS } from './catalog';
import { parseQuery, matchesFilters, recommendProblems } from './search';
import { getConflict, PRESETS } from './environment';
import { evaluateAnswer, launchDraft } from './grading';
import {
  buildCriteria,
  EXAMPLE,
  getInterview,
  isValidRubric,
  recommendExam,
} from './assessment';
import { getReviews, averageStars } from './session';

test('목표를 설정하면 각 역량에 맞는 문제를 먼저 보여주고 미설정 시 인기순으로 정렬한다', () => {
  const goals = ['데이터 분석', '코드 검증'];
  const problems = recommendProblems(goals);
  expect(problems.slice(0, 2).map((problem) => problem.goal)).toEqual(goals);
  expect(problems.every((problem) => goals.includes(problem.goal))).toBe(true);
  expect(recommendProblems([])[0].popularity).toBe(
    Math.max(...PROBLEMS.map((problem) => problem.popularity)),
  );
});

test('문장 검색에서 시간, 난이도, 역량을 추출하고 문제를 찾는다', () => {
  const query = parseQuery('30분 안에 풀 수 있는 초급 AI 코드 검증 문제');
  expect(query).toMatchObject({
    minutes: 30,
    goal: '코드 검증',
    level: '초급',
  });
  expect(
    PROBLEMS.filter((problem) => matchesFilters(problem, query)).map(
      (problem) => problem.id,
    ),
  ).toEqual(['coupon']);
  expect(parseQuery('1시간 30분 고급 코테')).toMatchObject({
    minutes: 90,
    level: '고급',
    type: '코테',
  });
  expect(
    PROBLEMS.some((problem) =>
      matchesFilters(problem, parseQuery('존재하지않는문제')),
    ),
  ).toBe(false);
  expect(
    PROBLEMS.every((problem) => matchesFilters(problem, parseQuery(''))),
  ).toBe(true);
});

test('문제별 도구 제한과 읽기 전용 충돌을 확인한다', () => {
  const [practice, coding] = PROBLEMS;
  expect(getConflict(practice, PRESETS['구현과 테스트'])).toContain('코테');
  expect(getConflict(coding, PRESETS['구현과 테스트'])).toBe('');
  expect(getConflict(coding, { ...PRESETS.기본, mode: '읽기 전용' })).toContain(
    '읽기 전용',
  );
});

test('환경을 배정할 때만 응시료를 차감하고 선택한 Skill을 유지한다', () => {
  const problem = PROBLEMS[1];
  const setup = PRESETS['구현과 테스트'];
  expect(launchDraft(problem.fee - 1, problem, setup)).toBeNull();
  expect(launchDraft(problem.fee, problem, setup)).toEqual({
    balance: 0,
    draft: { setup, elapsed: 0, answer: '' },
  });
});

test('문제별 채점 결과와 제출 기준이 일치한다', () => {
  for (const problem of PROBLEMS) {
    expect(evaluateAnswer(problem, '').score).toBe(0);
    if (problem.solution) {
      expect(evaluateAnswer(problem, problem.solution).score).toBe(100);
    }
  }
  expect(evaluateAnswer(PROBLEMS[1], '10000원 이상인 경우 테스트').score).toBe(
    100,
  );
});

test('사용자 후기 작성 후 같은 문제의 평점과 후기 수가 바뀐다', () => {
  const problem = PROBLEMS[0];
  const original = getReviews(problem, []);
  const reviews = getReviews(problem, [
    { id: problem.id, date: 1, author: '학습자', stars: 1, text: '후기' },
  ]);
  expect(reviews).toHaveLength(original.length + 1);
  expect(Number(averageStars(reviews))).toBeLessThan(
    Number(averageStars(original)),
  );
});

test('인재상에 따라 평가 기준표와 문제 추천을 변경하고 총점을 검증한다', () => {
  const criteria = buildCriteria(EXAMPLE);
  expect(isValidRubric(criteria)).toBe(true);
  expect(isValidRubric(criteria.slice(1))).toBe(false);
  const choices = recommendExam({
    ...EXAMPLE,
    criteria,
    level: '초급',
    time: 30,
  });
  expect(choices.map((problem) => problem.id)).toEqual(['coupon']);
  const other = buildCriteria({
    ...EXAMPLE,
    expectation: '데이터 분석을 수행하는 개발자',
  });
  expect(other[0].goal).toBe('데이터 분석');
  expect(
    recommendExam({ ...EXAMPLE, criteria: other }).every(
      (problem) => problem.goal === '데이터 분석',
    ),
  ).toBe(true);
});

test('면접 질문은 답안의 관련 구절과 담당자가 선택한 항목을 반영한다', () => {
  const criterion = buildCriteria(EXAMPLE)[0];
  const interview = getInterview(
    criterion,
    '주문을 조회했습니다. 반례로 오류를 찾았습니다.',
  );
  expect(interview.quote).toContain('반례로');
  expect(interview.question).toContain(criterion.name);
});
