import type {
  ProblemDetails,
  ProblemMaterial,
  ProblemRecommendation,
  ProblemSummary,
} from '@/components/problems/problem';

// 화면을 잡기 위한 예시 값이다. 문제 목록, 검색, 추천 API가 생기면 이 파일을 지운다.

export const sampleProblems: readonly ProblemSummary[] = [
  {
    id: '1001',
    title: '겹치지 않는 회의 시간 찾기',
    request: '다 같이 되는 시간을 찾기가 너무 힘들어요.',
    client: '총무팀',
    state: 'completed',
    difficulty: '쉬움',
    timeLimitMinutes: 60,
    averageScore: 78,
  },
  {
    id: '1002',
    title: '갑자기 사라진 주문을 찾아라',
    request: '분명히 들어온 주문인데 목록에 없어요.',
    client: '온라인 쇼핑몰',
    state: 'completed',
    difficulty: '보통',
    timeLimitMinutes: 90,
    averageScore: 64,
  },
  {
    id: '1003',
    title: '중복 주문을 걸러 매출 집계하기',
    request: '매출 합계가 실제보다 크게 나와요.',
    client: '정산팀',
    state: 'completed',
    difficulty: '보통',
    timeLimitMinutes: 90,
    averageScore: 71,
  },
  {
    id: '1004',
    title: '떨어지기 전에 재료 주문하기',
    request: '아침마다 재료가 모자라서 급하게 사러 가요.',
    client: '동네 빵집',
    state: 'not-started',
    difficulty: '쉬움',
    timeLimitMinutes: 60,
    averageScore: 82,
  },
  {
    id: '1005',
    title: '보강 수업 시간표 짜기',
    request: '보강 한 번 잡는 데 전화를 열 통씩 해요.',
    client: '학원 행정실',
    state: 'not-started',
    difficulty: '어려움',
    timeLimitMinutes: 120,
    averageScore: 52,
  },
  {
    id: '1006',
    title: '흩어진 고장 신고 모으기',
    request: '신고가 문자, 메일, 쪽지로 따로따로 와요.',
    client: '시설 관리팀',
    state: 'not-started',
    difficulty: '쉬움',
    timeLimitMinutes: 60,
    averageScore: 74,
  },
  {
    id: '1007',
    title: '고객센터의 대기 시간을 줄여라',
    request:
      '상담 대기가 너무 길어요. 대기 시간을 줄일 수 있는 도구를 만들어 주세요.',
    client: '고객센터 운영팀장',
    state: 'paused',
    difficulty: '보통',
    timeLimitMinutes: 90,
    averageScore: 66,
  },
  {
    id: '1008',
    title: '진료 예약 정리하기',
    request: '예약이 자꾸 겹쳐서 손님들이 오래 기다려요.',
    client: '동물병원',
    state: 'not-started',
    difficulty: '보통',
    timeLimitMinutes: 90,
    averageScore: 69,
  },
  {
    id: '1009',
    title: '공연 환불 문의 줄이기',
    request: '환불되냐는 전화만 하루 종일 받아요.',
    client: '공연 기획팀',
    state: 'not-started',
    difficulty: '어려움',
    timeLimitMinutes: 120,
    averageScore: 47,
  },
  {
    id: '1010',
    title: '봉사 시간 정확히 세기',
    request: '봉사 시간이 사람마다 다르게 적혀 있어요.',
    client: '봉사 단체',
    state: 'not-started',
    difficulty: '보통',
    timeLimitMinutes: 60,
    averageScore: null,
  },
];

const SAMPLE_MATERIALS: Readonly<Record<string, readonly ProblemMaterial[]>> = {
  '1001': [{ path: 'data/calendars.csv', description: '팀원들의 일정입니다.' }],
  '1002': [
    { path: 'data/orders.csv', description: '쇼핑몰의 주문 기록입니다.' },
  ],
  '1003': [
    { path: 'data/orders.csv', description: '한 달 동안의 주문 자료입니다.' },
  ],
  '1004': [
    { path: 'data/stock.csv', description: '재료를 쓰고 산 기록입니다.' },
  ],
  '1005': [
    { path: 'data/timetable.csv', description: '지금 쓰는 시간표입니다.' },
  ],
  '1006': [
    { path: 'data/reports.csv', description: '지난달에 받은 신고입니다.' },
  ],
  '1007': [
    { path: 'data/calls.csv', description: '고객센터의 상담 기록입니다.' },
  ],
  '1008': [
    { path: 'data/reservations.csv', description: '병원의 예약 기록입니다.' },
  ],
  '1009': [
    { path: 'data/inquiries.csv', description: '환불을 물은 전화 기록입니다.' },
  ],
  '1010': [
    { path: 'data/records.csv', description: '봉사자가 적은 시간입니다.' },
  ],
};

export function findSampleProblem(id: string): ProblemDetails | undefined {
  const problem = sampleProblems.find((candidate) => candidate.id === id);
  return (
    problem && {
      ...problem,
      job: '개발',
      materials: SAMPLE_MATERIALS[id] ?? [],
    }
  );
}

function findRecommendation(): ProblemRecommendation | null {
  const problem = sampleProblems.find(({ id }) => id === '1008');
  return problem
    ? {
        problem,
        reason:
          '지난 리포트에서 설계가 62점으로 가장 낮았습니다. 예외 상황을 묻는 연습이 되는 문제입니다.',
      }
    : null;
}

export const sampleRecommendation = findRecommendation();

const COMMON_QUESTIONS = [
  '이 결과물이 고객의 어떤 문제를 해결하나요?',
  '가장 먼저 확인한 조건은 무엇이고, 왜 그것부터 확인했나요?',
];

/** 실제 질문 가운데 셋은 제출한 코드를 읽고 만든다. */
export function getSampleQuestions(problemId: string): readonly string[] {
  if (problemId === '1007') {
    return [
      ...COMMON_QUESTIONS,
      '점심시간의 상담원 수를 절반으로 계산한 이유는 무엇인가요?',
      '상담 기록이 비어 있으면 어떻게 동작하나요?',
      '대기 시간이 같은 두 상담의 순서는 어떻게 정해지나요?',
    ];
  }
  return [
    ...COMMON_QUESTIONS,
    '받은 자료가 비어 있으면 어떻게 동작하나요?',
    '가장 오래 걸린 부분은 어디이고, 어떻게 해결했나요?',
    '시간이 더 있다면 무엇부터 고치겠나요?',
  ];
}

/** AI 검색을 대신해, 검색어의 단어가 하나라도 들어 있는 문제를 찾는다. */
export function searchSampleProblems(query: string): readonly ProblemSummary[] {
  const words = query.split(/\s+/).filter(Boolean);
  return sampleProblems.filter(({ title, request, client }) =>
    words.some((word) => `${title} ${request} ${client}`.includes(word)),
  );
}
