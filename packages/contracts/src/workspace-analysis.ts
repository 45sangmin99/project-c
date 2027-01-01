import { z } from 'zod';
import { SKILLS, type Skill } from './assessment.js';

const skill = z.enum(SKILLS);
export const workspaceScores = z.record(skill, z.number().min(0).max(100));
const explanation = z.string().trim().min(12).max(520);
const insight = z.strictObject({
  skill,
  reason: explanation,
  source: z.string().regex(/^(grade|P(?:[1-9]|1[0-2]))$/),
  quote: z.string().max(120).optional(),
});
export const workspaceFeedback = z.strictObject({
  strength: insight.extend({ repeat: explanation }),
  improvement: insight.extend({ action: explanation }),
  comparison: explanation,
  suggestion: explanation,
  check: explanation,
});
export type WorkspaceFeedback = z.infer<typeof workspaceFeedback>;

// 모델이 고른 구절은 원문에 있을 때만 사용한다. 인용이 부정확하면 근거 문장에서 직접 발췌한다.
export function promptExcerpt(
  prompts: readonly string[],
  insight: { source: string; reason: string; quote?: string },
) {
  if (insight.source === 'grade') return undefined;
  const prompt = prompts[Number(insight.source.slice(1)) - 1];
  if (!prompt) return undefined;
  const quote = insight.quote?.trim().replace(/^["“]|["”]$/g, '');
  if (
    quote &&
    quote.length >= 5 &&
    quote.length <= 120 &&
    prompt.includes(quote)
  )
    return quote;
  const terms = new Set(insight.reason.match(/[\p{L}\p{N}]{2,}/gu) ?? []);
  const pieces = prompt
    .split(/(?<=[.!?。])\s+|\n+/u)
    .flatMap((sentence) => sentence.match(/.{1,110}(?=\s|$)|.{1,110}/gu) ?? []);
  const matches = (part: string) =>
    [...terms].filter((t) => part.includes(t)).length;
  const best = pieces.sort((a, b) => matches(b) - matches(a))[0];
  // 문장이 여러 개인데 관련 구절을 특정할 수 없으면 출처만 표시한다.
  if (pieces.length > 1 && !matches(best)) return undefined;
  return best?.slice(0, 120).trim() || undefined;
}

export const workspaceAnalysis = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('pending') }),
  z.strictObject({
    state: z.literal('review'),
    reason: z.enum(['no-files', 'runtime', 'layout', 'unverified']),
  }),
  z.strictObject({
    state: z.literal('functional'),
    points: z.int().min(0).max(100),
    observed: z.int().min(1).max(100),
    total: z.literal(100),
  }),
  z.strictObject({
    state: z.enum(['available', 'disabled', 'balanced', 'insufficient']),
    scores: workspaceScores,
  }),
  z.strictObject({
    state: z.literal('complete'),
    scores: workspaceScores,
    feedback: workspaceFeedback,
  }),
]);
export type WorkspaceAnalysis = z.infer<typeof workspaceAnalysis>;

// 질문에는 응시 ID나 점수, 근거를 넣지 않는다. 서버가 소유권을 확인하고 직접 조회한다.
export const coachingQuestion = z.strictObject({
  skill,
  question: z.string().trim().min(1).max(600),
  previous: z.string().trim().min(1).max(600).optional(),
});
export type CoachingQuestion = z.infer<typeof coachingQuestion>;

// 예시 요청을 개인 점수에 대한 질문과 분리해 기록이 없어도 연습 사례를 볼 수 있게 한다.
export function asksForExample(question: string): boolean {
  const text = question.replace(/\s+/g, '');
  if (/예시말고|예시는?빼|예시없이|예시가아니/.test(text)) return false;
  return (
    /모범(풀이|답안|답변|사례|예시|프롬프트)|고득점(자|풀이|예시|사례|답안|프롬프트)|상위권(의)?(풀이|답안|사례)|잘한(사람|풀이|예시)/.test(
      text,
    ) ||
    (/(고득점|만점|좋은|잘쓴|잘한|상위권|높은점수|점수가높)/.test(text) &&
      /(예시|예제|사례|샘플|어떻게|보여|풀이|프롬프트)/.test(text))
  );
}

export const coachingExample = z.strictObject({
  solution: explanation,
  reason: explanation,
  suggestion: explanation,
  check: explanation,
});
export const coachingAnswer = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('insufficient'), skill }),
  coachingExample.extend({
    state: z.literal('example'),
    skill,
    scope: z.enum(['problem', 'general']),
  }),
  z.strictObject({
    state: z.literal('answered'),
    skill,
    source: insight.shape.source,
    quote: insight.shape.quote,
    reason: explanation,
    action: explanation,
    suggestion: explanation,
  }),
]);
export type CoachingAnswer = z.infer<typeof coachingAnswer>;

// 수강신청 문제의 정원은 고정값이다. MCP와 결과 화면이 같은 연습 예시를 사용한다.
export const ENROLLMENT_DESIGN = {
  solution:
    '학생과 강좌를 같은 순서로 잠근 뒤 중복 신청, 18학점 초과, 시간 충돌과 잔여석을 확인해요. 통과하면 신청 내역과 현재 신청 인원을 한 트랜잭션에서 갱신하고, 실패하면 모두 되돌려요. 강좌 정원은 바꾸지 않아요.',
  reason:
    '강좌를 잠근 뒤 잔여석을 다시 확인하면 마지막 자리를 두 명에게 배정하는 일을 막을 수 있어요. 학생 단위로도 요청을 순서대로 처리하면 서로 다른 강좌에 동시에 신청해도 학점 제한을 지킬 수 있어요. 잠금 순서를 통일하면 교착 상태의 위험도 줄어요.',
  suggestion:
    '강좌 정원은 고정하고 신청 내역과 현재 신청 인원만 함께 갱신해 줘. 같은 학생의 동시 신청과 여러 학생의 마지막 한 자리 경쟁을 나눠서, 검사 순서와 실패 시 되돌릴 항목을 설명해 줘.',
  check:
    '한 자리 남은 강좌에 자격이 있는 학생 100명이 동시에 신청하면 성공 응답과 신규 등록이 각각 한 건인지 확인해요. 15학점인 학생이 3학점 강좌 두 개에 동시에 신청해도 18학점을 넘지 않아야 해요.',
} satisfies z.infer<typeof coachingExample>;

type ExampleAnswer = Extract<CoachingAnswer, { state: 'example' }>;
export function needsDesignExample(answer: ExampleAnswer): boolean {
  if (answer.scope !== 'problem' || answer.skill !== '설계') return false;
  const text = [
    answer.solution,
    answer.reason,
    answer.suggestion,
    answer.check,
  ].join(' ');
  return (
    /강좌|수강|학점/.test(text) &&
    /정원(?:을|도|의)?\s*(?:변경|수정|증가|감소|차감|갱신)(?!하지\s*않)/.test(
      text,
    )
  );
}

// 실제 동료의 풀이를 수집하기 전까지 사용하는 교육용 예시다. 채점에는 쓰지 않는다.
export const SKILL_GUIDES = {
  설계: {
    criterion: '요구사항을 처리 순서와 예외 조건으로 나눴는가',
    example:
      '예약을 만들기 전에 잔여 수량과 중복 요청을 먼저 확인해요. 두 사람이 마지막 한 자리를 동시에 신청하면 한 명만 확정하고 다른 한 명은 대기로 처리하도록 정해요.',
    check:
      '정상 상황과 예외 상황을 하나씩 골라 각 단계에서 바뀌는 값을 설명해 보세요.',
  },
  결과물: {
    criterion: '산출물이 요구한 동작과 형식을 충족하는가',
    example:
      '보고서의 각 열을 요구사항과 대조해요. 매출 합계는 원본에서 직접 계산한 값과 비교하고 누락된 행도 별도로 표시해요.',
    check:
      '요구사항별로 예상 결과와 실제 결과를 한 줄씩 짝지어 누락을 확인해 보세요.',
  },
  '리소스 활용': {
    criterion: '필요한 자료와 도구를 골라 불필요한 반복을 줄였는가',
    example:
      '매장별로 같은 파일을 다시 읽는 대신 한 번만 읽고 매장별로 묶어요. 작은 표본에서 값이 같은지 확인한 뒤 전체 자료에 적용해요.',
    check: '변경 전후의 파일 읽기 횟수와 최종 결과를 비교해 보세요.',
  },
  이해도: {
    criterion: '역질문에서 본인이 선택한 방식의 원리와 한계를 설명했는가',
    example:
      '마지막 한 자리에 요청이 동시에 오면 둘 다 빈자리를 볼 수 있어요. 그래서 잔여 좌석이 있을 때만 한 번에 차감하고, 차감에 실패한 요청은 대기로 보낸다고 설명해요.',
    check:
      '선택한 장치를 빼면 어떤 입력에서 문제가 생기는지, 그 이유와 함께 자기 말로 설명해 보세요.',
  },
  검증: {
    criterion: '정상·경계·실패 사례와 기대 결과를 구체적으로 비교했는가',
    example:
      '빈 강의 신청뿐 아니라 정원이 찬 경우와 중복 요청을 따로 시험해요. 각각의 예상 인원과 명단을 미리 적고 실제 저장값과 대조해요.',
    check:
      '테스트마다 입력, 기대 결과, 실제 결과를 적고 실패한 항목을 수정 후 다시 실행해 보세요.',
  },
  소통: {
    criterion:
      '모호한 정책을 구체적인 질문으로 확인하고 답변을 작업에 반영했는가',
    example:
      '환불 기한이 모호하면 결제일과 배송일 중 어느 날부터 세는지 물어요. 답을 듣고 마지막 날의 처리 예시를 제시해 해석이 맞는지 확인해요.',
    check:
      '확인한 조건을 한 문장으로 정리하고 그 조건이 반영된 결과를 찾아보세요.',
  },
} satisfies Record<
  Skill,
  { criterion: string; example: string; check: string }
>;

export function scoreExtremes(scores: z.infer<typeof workspaceScores>) {
  const ordered = [...SKILLS].sort((a, b) => scores[b] - scores[a]);
  return { strength: ordered[0], improvement: ordered[ordered.length - 1] };
}
