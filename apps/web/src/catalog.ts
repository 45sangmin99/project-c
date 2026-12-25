export const GOALS = [
  '프롬프트 설계',
  '코드 검증',
  '데이터 분석',
  '문제 정의',
  '자동화',
  '알고리즘',
] as const;
export type Goal = (typeof GOALS)[number];
export const LEVELS = ['초급', '중급', '고급'] as const;
export const TYPES = [
  'AI 실습',
  '코테',
  '코파 프로브',
  '카카오 탑백',
  'AI 이해도',
] as const;

export type Problem = {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly goal: Goal;
  readonly type: (typeof TYPES)[number];
  readonly level: (typeof LEVELS)[number];
  readonly minutes: number;
  readonly fee: number;
  readonly scenario: string;
  readonly task: string;
  readonly rubric: [string, string, string];
  readonly answers?: string[];
  readonly solution?: string;
  readonly popularity: number;
  readonly comment: string;
};

export const PROBLEMS: Problem[] = [
  {
    id: 'support',
    title: '고객 문의 자동 분류 프롬프트 만들기',
    author: 'Prompt Lab',
    goal: '프롬프트 설계',
    type: 'AI 실습',
    level: '초급',
    minutes: 20,
    fee: 20,
    popularity: 312,
    scenario:
      '온라인 스토어에 들어오는 문의를 담당자에게 배정해야 합니다. “어제 주문한 신발이 아직 도착하지 않았어요. 송장 번호를 알려 주세요.” 같은 메시지가 매일 수백 건 쌓입니다.',
    task: '문의를 배송, 결제, 환불, 기타 중 하나로 분류하고, 분류와 한 줄 근거를 JSON으로 반환하는 프롬프트를 작성하세요. 내용이 모호한 경우도 고려하세요.',
    rubric: [
      '배송·결제·환불·기타 범주 정의',
      'JSON 출력 형식과 근거 명시',
      '모호한 입력의 처리 규칙',
    ],
    comment: '애매한 문의를 기타로 분류하는 조건을 직접 설계해 볼 수 있었어요.',
  },
  {
    id: 'coupon',
    title: 'AI가 작성한 할인 코드의 버그 찾기',
    author: '코드리뷰어',
    goal: '코드 검증',
    type: '코테',
    level: '초급',
    minutes: 30,
    fee: 30,
    popularity: 428,
    scenario:
      '쇼핑몰에서 1만 원 이상 구매 시 10% 할인됩니다. AI가 만든 아래 함수는 일부 고객에게 잘못된 금액을 보여 줍니다. 원 미만은 버립니다.\n\nfunction total(price) {\n  return price > 10000 ? price * 0.9 : price;\n}',
    task: '경계값을 포함한 실패 사례와 수정한 JavaScript 함수, 수정 후의 테스트 결과를 제출하세요.',
    rubric: [
      '경계값에서 오류 재현',
      '할인 조건과 금액 계산 수정',
      '변경 전후 테스트 결과 비교',
    ],
    comment: '경계값 하나를 놓쳤을 때의 영향을 직접 확인했어요.',
  },
  {
    id: 'cart',
    title: '장바구니 이탈 원인 분석하기',
    author: '데이터노트',
    goal: '데이터 분석',
    type: '코파 프로브',
    level: '중급',
    minutes: 40,
    fee: 40,
    popularity: 389,
    scenario:
      '결제 화면 개편 뒤 주문이 줄었습니다. 개편 전과 후의 방문자 수는 각각 1,000명입니다.\n\n방문 → 장바구니 → 결제 시작 → 주문 완료\n개편 전   1000 → 400 → 300 → 240\n개편 후   1000 → 420 → 210 → 168',
    task: '단계별 전환율을 계산하고 이탈이 증가한 구간, 원인 가설과 검증 실험을 제시하세요.',
    rubric: [
      '단계별 전환율 계산',
      '이탈 구간과 원인 가설 연결',
      '대조군과 성공 지표 설정',
    ],
    comment: '단순한 건수 대신 전환율로 비교하는 연습이 됐어요.',
  },
  {
    id: 'meeting',
    title: '회의록에서 실행 과제 추출하기',
    author: '워크로그',
    goal: '자동화',
    type: 'AI 실습',
    level: '초급',
    minutes: 15,
    fee: 10,
    popularity: 213,
    scenario:
      '“민지가 금요일까지 시안을 전달합니다. 준은 검토 후 배포 일정을 잡고, 다음 주에는 고객 인터뷰도 진행합시다.”',
    task: '회의록에서 과제·담당자·기한을 추출해 표로 만드는 프롬프트를 작성하세요. 정보가 없을 때의 표기 규칙을 정하세요.',
    rubric: ['과제 단위로 분리', '담당자·기한 추출 규칙', '누락된 정보의 표기'],
    comment: '담당자가 빠진 문장을 처리하는 부분이 유용했어요.',
  },
  {
    id: 'scope',
    title: '모호한 요청을 개발 명세로 바꾸기',
    author: '빌더스',
    goal: '문제 정의',
    type: '코파 프로브',
    level: '중급',
    minutes: 30,
    fee: 30,
    popularity: 255,
    scenario:
      '팀원이 “검색을 더 빠르게 해 주세요”라는 요청을 보냈습니다. 현재 검색의 응답 시간은 평균 1.2초이며 사용자가 가장 많이 검색하는 시간대는 저녁입니다.',
    task: '먼저 확인할 질문을 세 가지 적고 목표, 범위, 수용 기준을 담은 명세를 작성하세요.',
    rubric: [
      '요구 사항 확인 질문',
      '기능 범위와 제외 사항 정의',
      '측정 가능한 성능 목표',
    ],
    comment: '개발 전에 어떤 질문을 해야 할지 정리하기 좋았어요.',
  },
  {
    id: 'queue',
    title: '실시간 주문 대기열 설계하기',
    author: 'Dev Station',
    goal: '알고리즘',
    type: '코테',
    level: '고급',
    minutes: 60,
    fee: 50,
    popularity: 185,
    scenario:
      '초당 최대 10만 개의 주문이 들어옵니다. 우선순위가 높은 주문부터 처리하고 우선순위가 같으면 먼저 접수한 주문을 먼저 처리합니다.',
    task: '주문 추가 및 다음 주문 추출 함수를 작성하세요. 자료구조 선택 이유와 시간 복잡도를 주석으로 설명하세요.',
    rubric: [
      '동일 우선순위 처리',
      '자료구조와 시간 복잡도',
      '빈 대기열 테스트',
    ],
    comment: '동일한 우선순위를 어떻게 처리할지 고민하게 됩니다.',
  },
  {
    id: 'audit',
    title: '중복 집계된 매출 데이터 검증하기',
    author: '데이터노트',
    goal: '코드 검증',
    type: '코테',
    level: '중급',
    minutes: 35,
    fee: 40,
    popularity: 192,
    scenario:
      '주문과 상품을 조인하면 주문 금액이 상품 수만큼 반복됩니다. 행 형식은 [주문번호, 주문금액, 상품]입니다.\n[[1, 5000, "A"], [1, 5000, "B"], [2, 5000, "C"]]',
    task: '같은 금액의 다른 주문은 유지하면서 주문별 금액을 한 번씩 더하는 코드와 테스트를 작성하세요.',
    rubric: ['중복 행 처리', '주문 번호 단위 집계', '동일 금액의 반례 검증'],
    comment:
      '금액이 아닌 주문 번호로 중복을 구분해야 하는 이유가 잘 드러납니다.',
  },
  {
    id: 'ratio',
    title: '실험 그룹의 전환율 비교하기',
    author: 'Growth Team',
    goal: '데이터 분석',
    type: '카카오 탑백',
    level: '초급',
    minutes: 10,
    fee: 10,
    popularity: 274,
    scenario:
      '그룹 A는 방문자 200명 중 20명, 그룹 B는 방문자 150명 중 24명이 가입했습니다.',
    task: 'B의 가입 전환율은 A보다 몇 퍼센트포인트 높을까요? 단위 없이 정수만 제출하세요.',
    solution: '6',
    rubric: ['방문자 수 확인', '그룹별 전환율 계산', '퍼센트포인트 차이'],
    comment: '비율 차이의 단위를 다시 확인하게 됐어요.',
  },
  {
    id: 'ground',
    title: '근거 있는 답변을 만드는 방법',
    author: 'Prompt Lab',
    goal: '프롬프트 설계',
    type: 'AI 이해도',
    level: '초급',
    minutes: 5,
    fee: 10,
    popularity: 111,
    scenario: '사내 규정집만 근거로 답하는 도우미를 만들고 있습니다.',
    task: '규정집에서 답을 찾을 수 없을 때 가장 적절한 지시를 고르세요.',
    answers: [
      '가장 그럴듯한 규정을 추측한다',
      '근거가 없다고 안내한다',
      '다른 회사 규정을 인용한다',
      '질문을 반복한다',
    ],
    solution: '근거가 없다고 안내한다',
    rubric: ['출처 제한 이해', '근거 부재 판단', '응답 지시 선택'],
    comment: '짧은 시간에 기본기를 점검했어요.',
  },
  {
    id: 'workflow',
    title: '배포 실패 알림 워크플로 만들기',
    author: '워크로그',
    goal: '자동화',
    type: 'AI 실습',
    level: '고급',
    minutes: 50,
    fee: 50,
    popularity: 0,
    scenario:
      '배포 작업 실패 시 동일한 경고가 1분에 수십 번 전달됩니다. 서로 다른 서비스에서 동시 장애가 발생하기도 합니다.',
    task: '서비스별로 오류를 묶고 5분간 중복 알림을 억제하는 자동화 절차와 재시도 정책을 작성하세요.',
    rubric: ['서비스별 오류 분류', '중복 알림 억제 규칙', '재시도와 복구 알림'],
    comment: '',
  },
];

export function usesWorkspace(problem: Problem): boolean {
  return problem.type !== 'AI 이해도' && problem.type !== '카카오 탑백';
}

export function getRubric(
  problem: Problem,
): { name: string; points: number }[] {
  return problem.solution
    ? [{ name: '정답 일치', points: 100 }]
    : problem.rubric.map((name, index) => ({
        name,
        points: index === 0 ? 40 : 30,
      }));
}
