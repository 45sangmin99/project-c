import type { UserAlert } from '@/components/account/alerts-menu';
import type { Account } from '@/components/account/header-account';

// 화면을 잡기 위한 예시 값이다. 로그인과 알림 API가 생기면 이 파일을 지운다.

export const sampleAccount: Account = { name: 'ljm', note: '마친 응시 3회' };

export const sampleCompanyAccount: Account = {
  name: 'recruit01',
  note: '[기업 이름]',
};

export const sampleGraderAccount: Account = {
  name: 'grader02',
  note: '채점자 2',
};

export const sampleAlerts: readonly UserAlert[] = [
  {
    id: '1',
    title: '리포트가 나왔어요',
    text: '중복 주문을 걸러 매출 집계하기',
    href: '/reports/3',
    receivedAt: '2시간 전',
  },
  {
    id: '2',
    title: '이어서 풀 수 있는 문제가 있어요',
    text: '고객센터의 대기 시간을 줄여라',
    href: '/problems/1007/prepare',
    receivedAt: '3시간 전',
  },
];
