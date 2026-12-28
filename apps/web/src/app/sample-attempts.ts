import type { PracticeAttempt } from '@/components/account/attempt';
import { sampleReports } from './sample-reports';

// 화면을 잡기 위한 예시 값이다. 응시 기록 API가 생기면 이 파일을 지운다.

const PROBLEM_IDS: Readonly<Record<string, string>> = {
  '1': '1002',
  '2': '1001',
  '3': '1003',
};

export const sampleAttempts: readonly PracticeAttempt[] = [
  {
    id: '4',
    problemId: '1007',
    title: '고객센터의 대기 시간을 줄여라',
    date: '12월 24일',
    state: 'paused',
    timeLimitMinutes: 90,
    usedMinutes: 38,
    result: null,
  },
  ...sampleReports.map((report): PracticeAttempt => ({
    id: report.id,
    problemId: PROBLEM_IDS[report.id],
    title: report.problemTitle,
    date: report.date,
    state: 'completed',
    timeLimitMinutes: report.timeLimitMinutes,
    usedMinutes: report.usedMinutes,
    result: { rubricVersion: report.rubricVersion, scores: report.scores },
  })),
];
