import type { CompanyExam } from '@/components/company/exam';

// 시험 만들기 화면을 잡기 위한 예시 초안이다. 시험을 저장하는 API가 생기면 이 파일을 지운다.
// 이미 만든 시험은 API가 돌려준다. 예시는 packages/database/src/sample-company.ts에 있다.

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
];
