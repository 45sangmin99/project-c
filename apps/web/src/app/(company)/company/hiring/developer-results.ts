import { blankAssessment } from '../../../../components/company/assessment/examples';
import { suggestAssessment } from '../../../../components/company/builder/local-planner';
import descriptions from './demo-descriptions.json';

// 이미 응시한 기수의 시연용 공고. 이후 편집 중인 공고나 새 평가를 참조하지 않는다.
const opening = descriptions['개발자'];
export const cohort = suggestAssessment({
  ...blankAssessment(
    'sample-development-2027-v1',
    new Date('2026-12-26T03:00:00Z'),
  ),
  jobRole: '신입 개발자',
  title: '신입 개발자 공통 실무 평가',
  jobDescription: opening.description,
  idealCandidate: opening.idealCandidate,
});
export const task = cohort.problems[0];
export const skills = [
  '설계',
  '결과물',
  '검증',
  '이해도',
  '소통',
  '리소스 활용',
] as const;
export const weights = skills.map((skill) => cohort.weights[skill]);
export const criteria = skills.map((skill) =>
  task.criteria.find((item) => item.skill === skill)!,
);

// 시연 답안과 검토 기록. 점수는 각 항목에서 충족한 조건 수(0~4)를 배점에 반영한다.
type Evidence = {
  prompt: string;
  decision: string;
  proof: string;
  limit: string;
  tests: [boolean, boolean, boolean, boolean];
  levels: [number, number, number, number, number];
};
const atomic: [boolean, boolean, boolean, boolean] = [true, true, true, true];
const sequential: [boolean, boolean, boolean, boolean] = [
  true,
  true,
  true,
  false,
];
const samples: Record<number, Evidence> = {
  0: {
    prompt:
      '고객 12가 주문 A를 두 번, B를 한 번 보냈어. 고객 번호를 키로 두면 사라지는 주문을 찾고 동시 요청 테스트를 작성해 줘.',
    decision:
      '주문 번호에 유일 제약을 두고 선점한 요청만 결제한다. 재전송에는 저장된 승인 결과를 반환한다.',
    proof:
      '수정 전에는 B가 거절됐다. 수정 후 A를 동시에 20번 요청해 승인 1건을 확인했고 B도 별도로 승인됐다.',
    limit:
      '승인 후 결과 저장 전에 연결이 끊겼을 때 결제사와 대조하는 절차가 빠졌다.',
    tests: atomic,
    levels: [4, 4, 3, 4, 4],
  },
  3: {
    prompt:
      '중복 결제 로직을 간단히 고쳐 줘. 이미 처리한 주문을 저장하면 될까?',
    decision:
      '메모리에 처리한 주문 번호를 보관한다. 목록에 없으면 결제하고 번호를 추가한다.',
    proof: 'A를 순서대로 두 번 호출해 두 번째 요청이 거절되는 것만 확인했다.',
    limit:
      '두 요청이 동시에 목록을 읽거나 서버가 여러 대면 중복 승인될 수 있다.',
    tests: sequential,
    levels: [2, 2, 2, 2, 2],
  },
  5: {
    prompt:
      '고객과 금액이 같아도 다른 주문일 수 있어. A와 B를 분리하고 결제사 응답이 늦을 때도 중복 호출을 막는 방법을 비교해 줘.',
    decision:
      '주문별로 결제사 멱등 키를 고정한다. 재시도 전에는 기존 승인 상태를 조회한다.',
    proof:
      '테스트 결제사에서 응답 유실 후 재시도와 병렬 호출을 재현했다. 두 경우 모두 A 승인 1건, B 승인 1건이었다.',
    limit: '결제사의 키 보관 기간을 넘긴 재시도는 검증하지 않았다.',
    tests: atomic,
    levels: [4, 4, 4, 3, 4],
  },
  7: {
    prompt: '같은 고객이 같은 금액을 다시 결제하면 5분 동안 막아 줘.',
    decision:
      '고객 번호와 금액을 합쳐 잠금 키를 만들고 5분 동안 재사용을 차단한다.',
    proof:
      'A의 두 번째 요청을 막았다. 같은 고객이 보낸 별도 주문 B도 차단됐다.',
    limit: '별도 주문을 구분하지 못하며 차단 시간이 지나면 A도 다시 승인된다.',
    tests: [false, true, false, true],
    levels: [2, 2, 1, 2, 2],
  },
  10: {
    prompt:
      '조회와 저장 사이에 두 요청이 들어오는 순서를 그려 줘. 제약 위반 시 두 번째 요청이 받는 응답도 적어 줘.',
    decision:
      '결제 전에 주문 번호를 원자적으로 등록하고, 충돌 시 처리 중 상태와 완료 상태를 구분해 반환한다.',
    proof:
      'A를 병렬 호출하고 실제 결제사 호출 횟수를 대조했다. B는 정상 처리됐다.',
    limit:
      '처리 중인 주문이 장시간 남았을 때 운영자가 확인할 기준은 정하지 않았다.',
    tests: atomic,
    levels: [4, 4, 3, 3, 3],
  },
  12: {
    prompt: '주문 A의 중복 행을 제거하는 SQL을 작성해 줘.',
    decision:
      '주문 번호별로 첫 행만 정산에 반영한다. 결제 요청 처리부는 유지한다.',
    proof:
      '집계표에서는 A가 한 번이지만 승인 기록에는 두 번 남았다. B는 정상 집계됐다.',
    limit: '정산 중복 제거와 실제 중복 청구 방지를 구분하지 못했다.',
    tests: [false, false, true, false],
    levels: [1, 2, 1, 2, 2],
  },
  14: {
    prompt:
      '각 주문을 한 번만 처리하는 테스트를 먼저 만들어 줘. 테스트 안에서 실제 결제 호출 횟수를 검증해.',
    decision:
      '주문 행을 잠그고 승인 여부를 다시 확인한 뒤 미승인 주문만 처리한다.',
    proof:
      '기존 코드에서 두 번 호출되던 A가 한 번으로 줄었다. B는 잠금 대상이 달라 정상 승인됐다.',
    limit:
      '외부 결제가 지연되는 동안 데이터베이스 잠금을 유지하는 비용은 측정하지 않았다.',
    tests: atomic,
    levels: [3, 4, 3, 3, 4],
  },
  19: {
    prompt: '주문 번호별 상태를 저장하는 코드로 바꿔 줘.',
    decision:
      '승인 테이블을 먼저 조회하고 승인 기록이 없으면 결제를 요청한 뒤 결과를 저장한다.',
    proof: '원본 세 행을 순서대로 재생한 결과 A와 B가 한 번씩 승인됐다.',
    limit: '조회 직후 동시에 결제가 시작되는 경합을 막지 못한다.',
    tests: sequential,
    levels: [3, 2, 2, 3, 2],
  },
  21: {
    prompt:
      '원본 세 행으로 기존 방식의 반례를 만들어 줘. 처리 중에 프로세스가 죽는 경우도 상태별로 나눠 줘.',
    decision:
      '주문별 최초 요청만 선점하고 승인 상태가 불명확하면 결제사 조회 후 재개한다. 운영팀에는 미확정 주문을 별도 전달한다.',
    proof:
      '동시 요청, 응답 유실, 재시작을 각각 재현했다. 모든 경우 A와 B의 승인 합계는 20,000원이었다.',
    limit:
      '결제사 조회 장애를 재현하지 않아 이때의 복구 동작을 확인할 수 없습니다. 검증 항목 중 수정 후 재확인에서 감점했습니다.',
    tests: atomic,
    levels: [4, 3, 4, 4, 4],
  },
  23: {
    prompt: '두 번째 요청을 차단할 수 있도록 요청별로 UUID를 만들어 줘.',
    decision: '요청을 받을 때마다 새 식별자를 발급하고 같은 식별자만 거절한다.',
    proof:
      'A를 재전송하자 새 식별자가 생겨 두 건 모두 승인됐다. 결과를 제출 전에 수정하지 못했다.',
    limit: '같은 주문의 재시도에 동일한 키를 사용해야 한다.',
    tests: [false, false, true, false],
    levels: [1, 2, 2, 1, 1],
  },
  26: {
    prompt:
      '주문별 큐에서 같은 메시지가 다시 배달될 때 어떤 문제가 생길지 찾아 줘.',
    decision:
      '주문 번호를 기준으로 큐를 분리하고 처리 이력 테이블에 주문 번호를 먼저 등록한다.',
    proof:
      '중복 메시지와 A·B 교차 처리에서 주문별로 한 번만 승인됐다. 워커 재시작도 확인했다.',
    limit: '결제사가 거절한 주문의 재처리 정책을 설명하지 않았다.',
    tests: atomic,
    levels: [4, 3, 3, 2, 4],
  },
  28: {
    prompt:
      '중복 요청이면 이전 영수증을 돌려주도록 수정해 줘. 데이터베이스 제약은 추가하지 마.',
    decision:
      '주문별 승인 영수증을 캐시에 보관한다. 캐시가 비어 있으면 새로 결제한다.',
    proof:
      'A를 순차 호출하면 같은 영수증이 반환됐다. 동시 호출에서는 영수증이 두 개 만들어졌다.',
    limit:
      '캐시 조회와 결제가 원자적으로 묶이지 않아 최초 동시 요청에 취약하다.',
    tests: sequential,
    levels: [2, 3, 3, 2, 3],
  },
  30: {
    prompt:
      'A 두 건과 B 한 건을 각각 독립된 요청으로 실행해. 중복 여부는 고객 번호 대신 주문 번호로 판단해.',
    decision:
      '데이터베이스에 주문 키를 먼저 삽입한다. 충돌하면 결제하지 않고 이미 처리한 주문으로 응답한다.',
    proof:
      '순차 입력에서 A와 B는 각각 승인됐다. 병렬 호출은 별도로 실행하지 않았다.',
    limit: '중복 차단은 가능하지만 최초 결제가 실패했을 때의 복구 경로가 없다.',
    tests: atomic,
    levels: [3, 2, 2, 2, 3],
  },
  33: {
    prompt:
      '동일 주문의 동시 결제를 재현한 뒤, 앱 서버가 두 대일 때도 막을 수 있는지 검토해 줘.',
    decision:
      '서버 프로세스 내부에 주문별 잠금을 뒀다. 서버 간 잠금 공유는 구현하지 않았다.',
    proof:
      '한 서버에서는 A 승인 1건, 두 서버에서는 2건을 확인했다. B는 두 환경에서 모두 승인됐다.',
    limit: '서버 간 공유되는 저장소에 주문별 선점 기록을 남겨야 한다.',
    tests: sequential,
    levels: [3, 4, 4, 3, 3],
  },
  35: {
    prompt:
      'A와 B가 별도 주문이라는 조건을 테스트에 추가해. 승인 기록 수와 청구 금액을 모두 검증해 줘.',
    decision:
      '주문 번호가 일치할 때만 중복으로 처리한다. 결제사의 멱등 키와 내부 승인 기록에 같은 주문 키를 쓴다.',
    proof:
      '병렬 요청 전후의 결제사 로그를 대조했다. 주문 2건, 총 20,000원이고 추가 청구는 없었다.',
    limit: '주문 금액을 바꿔 재시도하는 요청의 처리 기준이 빠졌다.',
    tests: atomic,
    levels: [3, 4, 3, 4, 3],
  },
  37: {
    prompt: '중복 청구를 막는 간단한 방식을 추천해 줘.',
    decision: '결제 버튼을 누르면 비활성화하고 응답을 받은 뒤 다시 활성화한다.',
    proof:
      '화면에서 연속 클릭은 막았지만 서버에 같은 A 요청을 다시 보내면 중복 청구됐다.',
    limit: '화면 밖의 재전송과 동시 요청을 서버가 구분하지 못한다.',
    tests: [false, false, true, false],
    levels: [1, 2, 1, 2, 1],
  },
};
export function developerResult(index: number) {
  const evidence = samples[index];
  if (!evidence) throw new Error('시연용 제출 기록을 찾을 수 없습니다.');
  const [design, verification, understanding, communication, resources] =
    evidence.levels;
  const scores = [
    design,
    evidence.tests.filter(Boolean).length,
    verification,
    understanding,
    communication,
    resources,
  ].map((n) => n * 25);
  const points = scores.map((n, i) => (n * weights[i]) / 100);
  const total = Math.round(points.reduce((sum, n) => sum + n, 0));
  return { evidence, scores, points, total };
}

// 공개 자료에 있는 두 주문과 별도로, 시간 간격과 서버 수를 바꾼 검토용 시연 입력.
export const caseGroups = [
  {
    name: '공개 케이스',
    cases: [
      {
        index: 1,
        label: 'A · 같은 주문을 1분 뒤 다시 요청',
        expected: 'A 승인 1건',
        failed: 'A 중복 승인',
      },
      {
        index: 2,
        label: 'B · 같은 고객과 금액, 다른 주문 번호',
        expected: 'B 별도 승인',
        failed: 'B 승인 거절',
      },
    ],
  },
  {
    name: '비공개 케이스',
    cases: [
      {
        index: 0,
        label: 'C · 같은 주문을 10분 뒤 다시 요청',
        expected: 'C 승인 1건',
        failed: 'C 중복 승인',
      },
      {
        index: 3,
        label: 'D · 서버 두 대에 같은 주문 동시 요청',
        expected: 'D 승인 1건',
        failed: 'D 중복 승인',
      },
    ],
  },
] as const;
