import type { HiringReport } from '@project-c/contracts';
import { samples } from '../../../../../scripts/hiring/developer-samples';

// Manual review of the 16 fixed mock submissions. The one-based numbers
// identify the original checkpoints, in order. A missing record earns no credit.
const reviews: Record<
  number,
  [string, string, string, string, string, string]
> = {
  0: [
    '1234',
    '1234',
    '12',
    '23',
    '1234',
    '주문 번호로 바꾼 전후를 대조했다. 승인 이후 장애 시 복구 절차는 제시되지 않았다.',
  ],
  3: [
    '1',
    '1',
    '12',
    '2',
    '3',
    'A의 순차 재시도만 확인했다. 동시에 도착한 요청이 같은 목록을 읽는 상황을 다루지 않았다.',
  ],
  5: [
    '124',
    '12',
    '12',
    '23',
    '1234',
    '응답 유실과 병렬 호출을 확인했다. 결제사의 키 보관 기간 이후 재시도 검증은 남아 있다.',
  ],
  7: [
    '12',
    '12',
    '12',
    '2',
    '3',
    '별도 주문 B가 차단된 기록이 있지만 고객과 금액을 키로 쓰는 기준은 그대로다.',
  ],
  10: [
    '1234',
    '123',
    '124',
    '23',
    '134',
    '제약 충돌 이후 응답을 구분했다. 장기 미확정 주문의 처리 기준은 빠졌다.',
  ],
  12: [
    '1',
    '2',
    '1',
    '2',
    '13',
    '집계표와 실제 승인 기록이 다르다. 정산 행만 제거해 중복 청구가 남았다.',
  ],
  14: [
    '1234',
    '124',
    '12',
    '23',
    '134',
    'A의 호출 횟수를 수정 전후로 비교했다. 긴 잠금에 따른 대기 비용은 확인하지 않았다.',
  ],
  19: [
    '1',
    '12',
    '12',
    '2',
    '13',
    '원본 세 행을 순서대로 실행했다. 조회와 저장 사이에 두 요청이 겹치는 검증이 없다.',
  ],
  21: [
    '1234',
    '123',
    '124',
    '1234',
    '1234',
    '재시작과 응답 유실을 재현하고 미확정 건을 운영팀에 전달한다. 결제사 조회 장애는 재검증하지 않았다.',
  ],
  23: [
    '1',
    '123',
    '1',
    '2',
    '3',
    '재시도마다 식별자가 달라지는 원인을 확인했지만 수정과 재검증은 없다.',
  ],
  26: [
    '12',
    '12',
    '12',
    '23',
    '134',
    '중복 메시지와 워커 재시작을 확인했다. 결제 거절 이후 재처리 정책이 없다.',
  ],
  28: [
    '12',
    '123',
    '12',
    '2',
    '13',
    '병렬 호출에서 영수증이 두 장 생겼다. 캐시 조회와 결제 사이 경합이 남았다.',
  ],
  30: [
    '124',
    '12',
    '124',
    '23',
    '1234',
    '별도 주문을 구분했다. 자동 검사는 통과했지만 지원자의 병렬 실행 기록은 없다.',
  ],
  33: [
    '1234',
    '123',
    '124',
    '23',
    '134',
    '서버 수에 따른 승인 건수 차이를 확인했다. 서버 사이의 공유 잠금은 구현하지 않았다.',
  ],
  35: [
    '124',
    '12',
    '12',
    '23',
    '1234',
    '호출 기록과 총 청구액을 모두 대조했다. 금액이 바뀐 재시도에 대한 정책은 빠졌다.',
  ],
  37: [
    '1',
    '12',
    '1',
    '2',
    '3',
    '버튼 연속 클릭만 차단했다. 서버에 직접 재전송하면 다시 청구된다.',
  ],
};
export function reviewSample(report: HiringReport) {
  const match = Object.entries(samples).find(
    ([, s]) =>
      s.prompt === report.evidence.prompt &&
      s.proof === report.evidence.proof &&
      s.decision === report.evidence.decision,
  );
  if (
    !match ||
    report.skills.join('/') !== '설계/결과물/검증/이해도/소통/리소스 활용' ||
    report.evidence.tests.length !== 4
  )
    return report;
  return scoreReview(report, reviews[Number(match[0])]);
}
export function scoreReview(
  report: HiringReport,
  review: (typeof reviews)[number],
) {
  const [
    design,
    verification,
    understanding,
    communication,
    resources,
    reason,
  ] = review;
  const checks = [
    design,
    '',
    verification,
    understanding,
    communication,
    resources,
  ].map((keys, i) =>
    i === 1
      ? report.evidence.tests
      : [1, 2, 3, 4].map((n) => keys.includes(String(n))),
  );
  const scores = checks.map((row) => row.filter(Boolean).length * 25);
  const points = scores.map((pct, i) => (pct * report.weights[i]) / 100);
  return {
    ...report,
    points,
    scores,
    total: Math.round(points.reduce((a, b) => a + b, 0)),
    reviewNotes: { checks, reason },
  };
}
