import type { CompanyExam } from '@/components/company/exam';

// 화면을 잡기 위한 예시 값이다. 시험 API가 생기면 이 파일을 지운다.

/** 예시 자료의 날짜에 맞춘 오늘 */
export const SAMPLE_TODAY = '2027-01-12';

const DEFAULT_WEIGHTS = {
  설계: 20,
  결과물: 20,
  '리소스 활용': 10,
  이해도: 15,
  검증: 20,
  소통: 15,
};

interface SampleExam extends CompanyExam {
  readonly timeLimitMinutes: number;
}

export const sampleExams: readonly SampleExam[] = [
  {
    id: '1',
    name: '백엔드 개발자 1차 시험',
    state: 'open',
    problemId: '1003',
    problemTitle: '중복 주문을 걸러 매출 집계하기',
    timeLimitMinutes: 90,
    isProctored: true,
    startsOn: '2027-01-04',
    endsOn: '2027-01-17',
    weights: DEFAULT_WEIGHTS,
    applicants: [
      {
        id: 'a',
        name: '지원자 A',
        state: 'completed',
        finishedOn: '2027-01-08',
        usedMinutes: 74,
      },
      {
        id: 'b',
        name: '지원자 B',
        state: 'completed',
        finishedOn: '2027-01-11',
        usedMinutes: 88,
      },
      {
        id: 'c',
        name: '지원자 C',
        state: 'not-started',
        finishedOn: null,
        usedMinutes: null,
      },
    ],
  },
  {
    id: '2',
    name: '프런트엔드 개발자 1차 시험',
    state: 'draft',
    problemId: '1007',
    problemTitle: '고객센터의 대기 시간을 줄여라',
    timeLimitMinutes: 90,
    isProctored: true,
    startsOn: null,
    endsOn: null,
    weights: DEFAULT_WEIGHTS,
    applicants: [],
  },
  {
    id: '3',
    name: '백엔드 인턴 시험',
    state: 'closed',
    problemId: '1005',
    problemTitle: '보강 수업 시간표 짜기',
    timeLimitMinutes: 120,
    isProctored: false,
    startsOn: '2026-10-12',
    endsOn: '2026-10-25',
    weights: DEFAULT_WEIGHTS,
    applicants: [
      {
        id: 'g',
        name: '지원자 G',
        state: 'completed',
        finishedOn: '2026-10-20',
        usedMinutes: 112,
      },
      {
        id: 'h',
        name: '지원자 H',
        state: 'not-started',
        finishedOn: null,
        usedMinutes: null,
      },
    ],
  },
  {
    id: '4',
    name: '데이터 엔지니어 1차 시험',
    state: 'closed',
    problemId: '1002',
    problemTitle: '갑자기 사라진 주문을 찾아라',
    timeLimitMinutes: 90,
    isProctored: false,
    startsOn: '2026-11-16',
    endsOn: '2026-11-29',
    weights: DEFAULT_WEIGHTS,
    applicants: [
      {
        id: 'd',
        name: '지원자 D',
        state: 'completed',
        finishedOn: '2026-11-18',
        usedMinutes: 81,
      },
      {
        id: 'e',
        name: '지원자 E',
        state: 'completed',
        finishedOn: '2026-11-23',
        usedMinutes: 90,
      },
      {
        id: 'f',
        name: '지원자 F',
        state: 'completed',
        finishedOn: '2026-11-27',
        usedMinutes: 77,
      },
    ],
  },
];

export function findSampleExam(id: string): SampleExam | undefined {
  return sampleExams.find((exam) => exam.id === id);
}
