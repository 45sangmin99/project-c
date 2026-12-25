import { type Problem, getRubric } from './catalog';
import type { Setup } from './session';

const CHECKS: Record<string, RegExp[]> = {
  support: [
    /배송(?=[\s\S]*결제)|결제(?=[\s\S]*배송)/,
    /json|\{.*\}/i,
    /모호|애매|불명|기타/,
  ],
  coupon: [
    /10000|10,000|만\s*원/,
    />=|이상|\.floor/i,
    /테스트|assert|검증|console|test/i,
  ],
  cart: [/\d+\s*%|전환율/, /장바구니|결제/, /실험|대조|가설/],
  meeting: [/과제|작업|할 일/, /담당자|기한/, /미정|없|누락/],
  scope: [/질문|\?/, /범위|제외/, /\d|목표/],
  queue: [/우선|priority|heap/i, /복잡도|O\(/, /empty|없|빈|테스트/i],
  audit: [/set|map|중복/i, /id|번호|order/i, /테스트|검증|assert|test/i],
  workflow: [/서비스/, /중복|5분/, /재시도|복구/],
};
export function evaluateAnswer(
  problem: Problem,
  answer: string,
): { score: number; checks: boolean[] } {
  const checks = problem.solution
    ? [problem.solution === answer.trim()]
    : CHECKS[problem.id].map((pattern) => pattern.test(answer));
  const score = getRubric(problem).reduce(
    (sum, row, index) => sum + (checks[index] ? row.points : 0),
    0,
  );
  return { checks, score };
}
export function launchDraft(balance: number, problem: Problem, setup: Setup) {
  if (balance < problem.fee) {
    return null;
  }
  return {
    balance: balance - problem.fee,
    draft: { setup, answer: '', elapsed: 0 },
  };
}
