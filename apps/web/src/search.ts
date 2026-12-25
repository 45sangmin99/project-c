import {
  GOALS,
  LEVELS,
  PROBLEMS,
  TYPES,
  type Goal,
  type Problem,
} from './catalog';

const TOPICS: Record<Goal, RegExp> = {
  '프롬프트 설계': /프롬프트|prompt|지시문|LLM/i,
  '코드 검증':
    /코드\s*(검증|리뷰|테스트)|디버깅|버그|반례|오류|리팩터링|테스트/,
  '데이터 분석': /데이터|분석|전환율|통계|SQL/i,
  '문제 정의': /문제\s*정의|요구\s*사항|명세|기획/,
  자동화: /자동화|워크플로|에이전트|agent|자동\s*처리/i,
  알고리즘: /알고리즘|자료\s*구조|탐색|정렬/,
};
export function findGoals(text: string): Goal[] {
  return GOALS.filter((goal) => TOPICS[goal].test(text));
}

export type Filters = {
  goal: string;
  level: string;
  type: string;
  minutes: number;
  keyword: string;
};
export function parseQuery(query: string): Filters {
  const text = query
    .trim()
    .replace(/입문|쉬운|초보/g, '초급')
    .replace(/어려운|심화/g, '고급');
  const goal = findGoals(text)[0] ?? '';
  const level = LEVELS.find((value) => text.includes(value)) ?? '';
  const type =
    TYPES.find((value) => text.toLowerCase().includes(value.toLowerCase())) ??
    '';
  const minutes =
    Number(text.match(/(\d+)\s*분/)?.[1] ?? 0) +
    60 * Number(text.match(/(\d+)\s*시간/)?.[1] ?? 0);
  // 일반적인 문장 조각은 검색어로 취급하지 않는다. 제목이나 출제자 전체가 맞으면 우선한다.
  if (
    text &&
    PROBLEMS.some((problem) => [problem.title, problem.author].includes(text))
  ) {
    return { goal: '', level: '', type: '', minutes: 0, keyword: text };
  }
  const keyword = text.match(
    /고객|문의|할인|장바구니|이탈|회의록|배포|매출|주문|결제|대기열|규정집|실험|자바스크립트|javascript/i,
  )?.[0];
  return {
    goal,
    level,
    type,
    minutes,
    keyword:
      keyword === '자바스크립트'
        ? 'javascript'
        : (keyword ?? (goal || level || type || minutes ? '' : text)),
  };
}
export function matchesFilters(problem: Problem, filters: Filters): boolean {
  const { goal, level, type, minutes, keyword } = filters;
  const content = [
    problem.title,
    problem.goal,
    problem.type,
    problem.author,
    problem.scenario,
    problem.task,
    ...problem.rubric,
  ]
    .join(' ')
    .toLowerCase();
  return (
    (!goal || goal === problem.goal) &&
    (!level || level === problem.level) &&
    (!type || type === problem.type) &&
    (!minutes || problem.minutes <= minutes) &&
    content.includes(keyword.toLowerCase())
  );
}

export function recommendProblems(goals: readonly string[]): Problem[] {
  if (!goals.length) {
    return PROBLEMS.toSorted((a, b) => b.popularity - a.popularity);
  }
  const groups = goals.map((goal) =>
    PROBLEMS.filter((problem) => problem.goal === goal),
  );
  return Array.from(
    { length: Math.max(...groups.map((group) => group.length)) },
    (_, index) => groups.flatMap((group) => group.slice(index, index + 1)),
  ).flat();
}
