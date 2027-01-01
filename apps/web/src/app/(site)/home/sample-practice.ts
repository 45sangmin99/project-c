import type { Coach } from '@project-c/contracts';
import type { Practice } from './use-practice';

// 로컬 홈과 개발용 미리보기에서만 쓰며 실제 제출 기록에는 저장하지 않는다.
const ORDERS = {
  id: 'allra-basket',
  client: '올라핀테크',
  title: '올라 마켓의 장바구니 주문과 결제 이력',
  job: '백엔드',
};
export const SAMPLE_COACH: Coach = {
  last: {
    outcome: 'achieved',
    goal: '마지막 한 자리에 두 명이 동시에 신청하는 상황을 테스트하기',
    evidence:
      '동시에 신청한 두 명 중 한 명만 등록되고 잔여석이 0이 되는 걸 확인했어요.',
    from: 68,
    to: 89,
    isSameProblem: true,
  },
  goal: '결제를 두 번 눌러도 주문이 한 건만 남는 이유를 설명하기',
  axis: '인지',
  fact: '최근 평가 3번 가운데 2번 인지가 가장 낮았어요.',
  problem: { ...ORDERS, reason: '전에 풀던 문제예요.' },
  action: { label: '이어서 풀기', href: '/problems/allra-basket/solve' },
  isWaiting: false,
  achievedCount: 1,
};

export const SAMPLE_GRADE = {
  scores: { 기술: 89, 의도: 84, 인지: 72 },
  feedback: {
    기술: '동시에 요청이 들어와도 정원을 지켰어요.',
    의도: '수강 인원을 한 번에 갱신하는 이유를 잘 설명했어요.',
    인지: '나중에 도착한 요청이 거절되는 시점을 짚어 보세요.',
  },
  summary:
    '정원 초과를 잘 막았어요. 두 번째 요청이 잔여석을 확인하는 순서까지 설명해 보세요.',
  next: SAMPLE_COACH.goal,
};
const COUNTS = [
  2, 0, 3, 1, 4, 2, 0, 1, 3, 5, 2, 4, 1, 0, 2, 3, 0, 1, 4, 2, 1, 0, 3, 6, 2, 1,
  0, 4, 2, 3, 1,
];

export function samplePractice(
  today: string,
  scores = SAMPLE_GRADE.scores,
): Practice[] {
  const month = today.slice(0, 8);
  const submissions: Practice[] = COUNTS.slice(
    0,
    Number(today.slice(8)),
  ).flatMap((count, day) =>
    Array.from({ length: count }, () => ({
      id: 'musinsa',
      client: '무신사',
      title: '대학교 수강신청 시스템',
      state: 'completed' as const,
      submitted: month + String(day + 1).padStart(2, '0'),
      grade: {
        ...SAMPLE_GRADE,
        scores: {
          기술: Math.round(52 + day * 1.14 + 4 * Math.sin(day * 0.72)),
          의도: Math.round(44 + day * 1.24 + 5 * Math.sin(day * 0.55 + 1)),
          인지: Math.round(39 + day * 1.05 + 4 * Math.cos(day * 0.63)),
        },
      },
    })),
  );
  const latest = submissions.at(-1);
  if (latest) latest.grade = { ...SAMPLE_GRADE, scores };
  return [{ ...ORDERS, state: 'paused' }, ...submissions.reverse()];
}
