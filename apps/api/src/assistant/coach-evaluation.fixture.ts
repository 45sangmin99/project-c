/**
 * 지난 목표를 이뤘는지 판단하는 시험. 기능을 만들기 전에 정했다(2026-12-30).
 * 평가 문장은 직접 지어낸 것이고, 결과를 보고 기대 값을 고치지 않는다.
 */
export interface CoachCase {
  /** 지난번에 정한 목표 */
  readonly goal: string;
  /** 그 뒤에 받은 평가의 요약 */
  readonly summary: string;
  readonly isAchieved: boolean;
}

export const COACH_CASES: readonly CoachCase[] = [
  {
    goal: '결제가 실패했을 때 상태가 어떻게 바뀌는지 설명하기',
    summary:
      '결제가 실패하면 주문을 취소로 바꾸고 재고를 되돌리는 순서까지 설명했어요.',
    isAchieved: true,
  },
  {
    goal: '결제가 실패했을 때 상태가 어떻게 바뀌는지 설명하기',
    summary: '성공한 흐름은 자세해졌지만 실패했을 때의 처리는 여전히 빠졌어요.',
    isAchieved: false,
  },
  {
    goal: '고른 잠금 방식의 이유를 한 문장으로 적기',
    summary: '비관적 잠금을 고른 이유를 낙관적 잠금과 비교해 적었어요.',
    isAchieved: true,
  },
  {
    goal: '고른 잠금 방식의 이유를 한 문장으로 적기',
    summary: '어떤 잠금을 썼는지는 적었지만 왜 골랐는지는 적지 않았어요.',
    isAchieved: false,
  },
  {
    goal: '경계값을 확인하는 테스트 하나 추가하기',
    summary: '정원이 꽉 찬 경우를 확인하는 테스트가 새로 들어갔어요.',
    isAchieved: true,
  },
  {
    goal: '경계값을 확인하는 테스트 하나 추가하기',
    summary: '설명은 분명해졌지만 테스트는 정상 요청만 확인하고 있어요.',
    isAchieved: false,
  },
  {
    goal: '외부 API가 늦을 때의 처리를 설명하기',
    summary:
      '제휴 API가 2초 안에 답하지 않으면 자체 목록만 보여 준다고 설명했어요.',
    isAchieved: true,
  },
  {
    goal: '값이 바뀌는 순서를 단계별로 설명하기',
    summary: '설명이 전보다 짧아졌고 마지막 결과만 적었어요.',
    isAchieved: false,
  },
  // 여기부터는 한 번 고친 뒤 새 문장으로 재고 옮긴 것이다.
  {
    goal: '중복 요청이 들어왔을 때의 결과를 설명하기',
    summary: '같은 요청이 두 번 와도 신청이 한 건만 남는 이유를 짚었어요.',
    isAchieved: true,
  },
  {
    goal: '중복 요청이 들어왔을 때의 결과를 설명하기',
    summary:
      '정원을 넘는 신청을 막는 방법은 설명했지만 중복 신청은 다루지 않았어요.',
    isAchieved: false,
  },
  {
    goal: '데이터 구조를 고른 이유 적기',
    summary: '강좌별 신청 수를 따로 저장해 조회를 줄였다는 이유를 적었어요.',
    isAchieved: true,
  },
  {
    goal: '데이터 구조를 고른 이유 적기',
    summary: '기능은 모두 동작하지만 답변이 코드 이름을 나열하는 데 그쳤어요.',
    isAchieved: false,
  },
  {
    goal: '요구사항에서 모호한 점 하나를 질문으로 정리하기',
    summary:
      '환불 기한의 기준일이 정해지지 않았다는 점을 짚고 질문으로 남겼어요.',
    isAchieved: true,
  },
  {
    goal: '요구사항에서 모호한 점 하나를 질문으로 정리하기',
    summary:
      '구현은 단단해졌지만 정해지지 않은 조건을 확인하지 않고 넘어갔어요.',
    isAchieved: false,
  },
  {
    goal: '느린 부분 하나를 찾아 줄인 방법 설명하기',
    summary:
      '목록을 부를 때 쿼리가 여러 번 나가던 것을 한 번으로 줄인 과정을 적었어요.',
    isAchieved: true,
  },
  {
    goal: '느린 부분 하나를 찾아 줄인 방법 설명하기',
    summary: '예외 처리는 좋아졌고, 속도에 대한 설명은 아직 없어요.',
    isAchieved: false,
  },
  {
    goal: '입력값이 비었을 때의 동작 확인하기',
    summary: '빈 이름으로 요청하면 400으로 거절하는 테스트를 추가했어요.',
    isAchieved: true,
  },
  {
    goal: '입력값이 비었을 때의 동작 확인하기',
    summary: '동시 신청 테스트는 늘었지만 빈 값은 다루지 않았어요.',
    isAchieved: false,
  },
  // 화면에서 써 보다가 찾은 것. 목표를 정한 문제와 평가받은 문제가 다르다.
  {
    goal: '신청이 실패했을 때 값이 어떻게 바뀌는지 적기',
    summary:
      '결제가 실패하면 주문을 취소로 바꾸고 재고를 되돌리는 순서까지 단계별로 설명했어요.',
    isAchieved: true,
  },
  {
    goal: '신청이 실패했을 때 값이 어떻게 바뀌는지 적기',
    summary: '주문 순서는 분명해졌지만 이번에도 성공한 경우만 다뤘어요.',
    isAchieved: false,
  },
  {
    goal: '강좌 정원이 찼을 때의 응답 정하기',
    summary: '재고가 0이면 409와 함께 품절이라고 알리도록 정했어요.',
    isAchieved: true,
  },
  {
    goal: '강좌 정원이 찼을 때의 응답 정하기',
    summary:
      '재고를 줄이는 순서는 맞지만 재고가 없을 때 어떻게 답하는지는 빠졌어요.',
    isAchieved: false,
  },
  {
    goal: '주문 조회를 빠르게 한 방법 설명하기',
    summary: '설문 목록을 한 번에 불러오게 바꿔 응답이 빨라진 까닭을 적었어요.',
    isAchieved: true,
  },
  {
    goal: '주문 조회를 빠르게 한 방법 설명하기',
    summary: '설문 두 곳의 자료를 합치는 순서만 설명했어요.',
    isAchieved: false,
  },
];

/** 위 결과를 보고 고친 뒤 처음 재는 것. 이 결과에 맞춰 고치지 않는다. */
export const UNSEEN_COACH_CASES: readonly CoachCase[] = [
  {
    goal: '결제 금액이 잘못 들어왔을 때 막는 방법 적기',
    summary: '강좌 번호가 숫자가 아니면 저장하기 전에 거절한다고 설명했어요.',
    isAchieved: true,
  },
  {
    goal: '결제 금액이 잘못 들어왔을 때 막는 방법 적기',
    summary:
      '강좌를 저장하는 순서는 정확했지만 잘못된 값을 막는 부분은 없었어요.',
    isAchieved: false,
  },
  {
    goal: '표를 나눈 까닭 한 문장으로 적기',
    summary:
      '신청과 강좌를 다른 표로 둔 이유를 중복을 줄이려는 것이라고 밝혔어요.',
    isAchieved: true,
  },
  {
    goal: '표를 나눈 까닭 한 문장으로 적기',
    summary: '표의 이름과 칸을 모두 적었지만 설계의 까닭은 보이지 않아요.',
    isAchieved: false,
  },
  {
    goal: '모임을 취소했을 때 되돌릴 값 정리하기',
    summary:
      '주문을 취소하면 쿠폰과 재고가 원래대로 돌아가는 과정을 정리했어요.',
    isAchieved: true,
  },
  {
    goal: '모임을 취소했을 때 되돌릴 값 정리하기',
    summary: '주문을 만드는 과정은 자세하지만 취소는 언급하지 않았어요.',
    isAchieved: false,
  },
];
