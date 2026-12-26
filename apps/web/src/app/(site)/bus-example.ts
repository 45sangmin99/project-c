import type { SkillScores } from '@/components/report/skills';

// 랜딩페이지 전용 예시. 실제 문제와 제출 기록을 사용하지 않는다.
export const BUS_EXAMPLE = {
  title: '버스 정류장 최적 배치',
  requirement:
    '101번과 203번이 모두 지나는 곳 중 평균 도보 거리가 가장 짧은 곳을 찾으세요.',
  file: 'stops.csv',
  output: 'stops.html',
  question: '가장 가까운 정류장 후보는 어디야?',
  initialReply: '시장 앞이에요. 평균 120m예요.',
  request: '101번과 203번이 모두 지나는 곳만 비교해 줘.',
  correction:
    '시장 앞은 203번이 안 지나네요. 도서관 앞이 시청 앞보다 70m 더 가까워요.',
  buildRequest: '두 곳의 비교표를 HTML로 만들어 줘.',
  stops: [
    { name: '시장 앞', routes: '101', distance: 120 },
    { name: '도서관 앞', routes: '101 · 203', distance: 210 },
    { name: '시청 앞', routes: '101 · 203', distance: 280 },
  ],
  scores: {
    설계: 62,
    결과물: 91,
    '리소스 활용': 72,
    이해도: 86,
    검증: 94,
    소통: 88,
  } satisfies SkillScores,
  feedback: [
    { skill: '검증', title: '203번이 지나지 않는 시장 앞을 제외했어요.' },
    { skill: '설계', title: '첫 요청에 두 노선 조건을 명시해 보세요.' },
  ],
} as const;
