import type { PracticeReport } from '@/components/report/report';

// 화면을 잡기 위한 예시 값이다. 리포트 API가 생기면 이 파일을 지운다.
// 세부 항목과 배점은 아직 정해지지 않았다.

/** 최근 응시가 맨 앞에 온다. */
export const sampleReports: readonly PracticeReport[] = [
  {
    id: '3',
    problemTitle: '중복 주문을 걸러 매출 집계하기',
    date: '12월 22일',
    timeLimitMinutes: 90,
    usedMinutes: 72,
    tool: 'Claude Code, Claude Sonnet 5.6',
    rubricVersion: 2,
    scores: {
      설계: 62,
      결과물: 91,
      '리소스 활용': 72,
      이해도: 86,
      검증: 94,
      소통: 88,
    },
    strength: {
      skill: '검증',
      score: 94,
      title: '빠진 주문을 찾아냈어요',
      description:
        '합계 보고서에서 B-42가 빠진 것을 발견했습니다. 고친 뒤에는 두 주문의 합계가 24,000원인지 다시 확인했습니다.',
    },
    improvement: {
      skill: '설계',
      score: 62,
      title: '처음부터 중복 기준을 알려 주세요',
      description:
        '담당자에게 확인한 기준이 AI에 보낸 첫 요청에서 빠졌습니다. 34분 뒤에 기준을 알려 주고서야 합계가 맞았습니다.',
      suggestion:
        '주문 번호가 같을 때만 한 건으로 세고, 금액이 같아도 번호가 다르면 각각 더해 줘.',
    },
    evidences: {
      설계: {
        summary: '확인한 기준이 첫 요청에 없습니다',
        explanation:
          '14:08에 중복이 생기는 이유를 물어 기준을 알아냈지만, 4분 뒤 요청에는 “중복된 주문”이라고만 적었습니다. AI가 금액이 같은 주문까지 중복으로 처리했습니다. 주문 번호가 비어 있을 때 어떻게 할지도 정하지 않았습니다.',
        record: {
          id: '3-1412',
          time: '14:12',
          kind: 'AI에 보낸 요청',
          text: '중복된 주문을 빼고 매출을 합산해 줘.',
        },
        criteria: [
          { name: '중복 판별 기준', points: 24, maxPoints: 40 },
          { name: '예외 조건 설계', points: 14, maxPoints: 30 },
          { name: '작업 나누기', points: 24, maxPoints: 30 },
        ],
      },
      결과물: {
        summary: '숨긴 주문에서도 합계가 맞았습니다',
        explanation:
          '두 번 들어온 주문과 부분 취소를 모두 걸러 냈습니다. 주문 번호가 비어 있는 전화 주문은 매출에서 빠졌습니다.',
        record: {
          id: '3-1514',
          time: '15:14',
          kind: '제출한 결과물',
          text: '제출',
        },
        criteria: [
          { name: '합계의 정확성', points: 53, maxPoints: 60 },
          { name: '오류 안내', points: 38, maxPoints: 40 },
        ],
      },
      '리소스 활용': {
        summary: '받은 자료를 먼저 살펴봤습니다',
        explanation:
          '주문 자료의 형식을 확인하고 시작했습니다. 다만 앞의 20줄만 봐서 번호가 비어 있는 줄을 놓쳤습니다.',
        record: {
          id: '3-1405',
          time: '14:05',
          kind: '실행한 명령',
          text: 'head -n 20 data/orders.csv',
        },
        criteria: [
          { name: '자료 확인', points: 32, maxPoints: 50 },
          { name: 'AI 도구 사용', points: 40, maxPoints: 50 },
        ],
      },
      이해도: {
        summary: '만든 이유를 자기 말로 설명했습니다',
        explanation:
          '주문 번호를 기준으로 삼은 이유와 부분 취소를 빼는 순서를 정확히 답했습니다. 번호가 비어 있을 때의 동작은 모른다고 답했습니다.',
        record: {
          id: '3-1522',
          time: '15:22',
          kind: '제출 후 답변',
          text: '제출 후 질문 5개에 답변',
        },
        criteria: [
          { name: '만든 이유', points: 46, maxPoints: 50 },
          { name: '예외 상황의 동작', points: 40, maxPoints: 50 },
        ],
      },
      검증: {
        summary: '합계를 직접 다시 계산했습니다',
        explanation:
          '테스트가 통과한 뒤에도 보고서를 읽어 빠진 주문을 찾았고, 고친 뒤 두 주문의 합계를 다시 확인했습니다.',
        record: {
          id: '3-1441',
          time: '14:41',
          kind: '실행한 명령',
          text: 'npm test',
        },
        criteria: [
          { name: '결과 확인', points: 48, maxPoints: 50 },
          { name: '오류 수정', points: 46, maxPoints: 50 },
        ],
      },
      소통: {
        summary: '중복이 생기는 이유부터 물었습니다',
        explanation:
          '기능이 아니라 이유를 물어 기준을 알아냈고, 매출을 세는 날짜도 확인했습니다. 번호가 없는 주문은 묻지 않았습니다.',
        record: {
          id: '3-1408',
          time: '14:08',
          kind: '고객에게 한 질문',
          text: '같은 주문이 두 번 들어오는 이유가 있나요?',
        },
        criteria: [
          { name: '핵심 질문', points: 47, maxPoints: 50 },
          { name: '빠진 조건 확인', points: 41, maxPoints: 50 },
        ],
      },
    },
    conditions: [
      {
        id: '1',
        text: '응답이 늦으면 같은 주문이 같은 번호로 한 번 더 들어온다',
        result: 'asked',
        explanation:
          '14:08에 “같은 주문이 두 번 들어오는 이유가 있나요?”라고 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '하루 매출은 결제한 날이 아니라 주문한 날로 센다',
        result: 'asked',
        explanation: '14:10에 매출을 세는 날짜를 물어 알아냈습니다.',
      },
      {
        id: '3',
        text: '금액이 음수인 줄은 부분 취소다',
        result: 'discovered',
        explanation:
          '묻지 않았지만 주문 자료에서 찾아 합계에 맞게 반영했습니다. 감점하지 않습니다.',
      },
      {
        id: '4',
        text: '주문 번호가 비어 있는 전화 주문도 매출에 넣는다',
        result: 'missed',
        explanation:
          '주문 자료에 번호가 빈 줄이 있었습니다. “번호가 없는 주문은 어떤 주문인가요?”라고 물어보면 알 수 있었습니다.',
      },
    ],
    records: [
      {
        id: '3-1405',
        time: '14:05',
        kind: 'command',
        text: 'head -n 20 data/orders.csv',
        skill: '리소스 활용',
      },
      {
        id: '3-1408',
        time: '14:08',
        kind: 'question',
        text: '같은 주문이 두 번 들어오는 이유가 있나요?',
        skill: '소통',
      },
      {
        id: '3-1410',
        time: '14:10',
        kind: 'question',
        text: '하루 매출은 주문한 날로 세나요, 결제한 날로 세나요?',
        skill: '소통',
      },
      {
        id: '3-1412',
        time: '14:12',
        kind: 'instruction',
        text: '중복된 주문을 빼고 매출을 합산해 줘.',
        skill: '설계',
      },
      {
        id: '3-1413',
        time: '14:13',
        kind: 'file-change',
        text: 'src/orders.ts',
      },
      {
        id: '3-1429',
        time: '14:29',
        kind: 'instruction',
        text: '금액이 음수인 줄은 부분 취소야. 매출에서 빼 줘.',
        skill: '설계',
      },
      {
        id: '3-1435',
        time: '14:35',
        kind: 'unrecorded',
        text: 'src/orders.ts',
      },
      {
        id: '3-1441',
        time: '14:41',
        kind: 'command',
        text: 'npm test',
        note: '보고서에서 B-42가 빠진 것을 확인',
        skill: '검증',
      },
      {
        id: '3-1446',
        time: '14:46',
        kind: 'instruction',
        text: '주문 번호가 같을 때만 한 건으로 세고, 금액이 같아도 번호가 다르면 각각 더해 줘.',
        skill: '설계',
      },
      {
        id: '3-1452',
        time: '14:52',
        kind: 'command',
        text: 'node scripts/total.mjs B-41 B-42',
        note: '두 주문의 합계 24,000원을 확인',
        skill: '검증',
      },
      {
        id: '3-1514',
        time: '15:14',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '3-1522',
        time: '15:22',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '8분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  {
    id: '2',
    problemTitle: '겹치지 않는 회의 시간 찾기',
    date: '12월 18일',
    timeLimitMinutes: 60,
    usedMinutes: 51,
    tool: 'Claude Code, Claude Sonnet 5.6',
    rubricVersion: 2,
    scores: {
      설계: 58,
      결과물: 84,
      '리소스 활용': 70,
      이해도: 81,
      검증: 85,
      소통: 82,
    },
    strength: {
      skill: '검증',
      score: 85,
      title: '겹치는 일정을 직접 만들어 확인했어요',
      description:
        '두 사람의 일정이 30분만 겹치는 자료를 따로 만들어, 그 시간이 후보에서 빠지는지 확인했습니다.',
    },
    improvement: {
      skill: '설계',
      score: 58,
      title: '후보를 고르는 순서를 정해 주세요',
      description:
        '되는 시간을 모두 찾으라고만 시켜 후보가 40개 넘게 나왔습니다. 무엇을 먼저 보여 줄지는 정하지 않았습니다.',
      suggestion:
        '이번 주에서 가장 이른 시간부터 세 개만 보여 주고, 점심시간은 빼 줘.',
    },
    evidences: {
      설계: {
        summary: '보여 줄 순서를 정하지 않았습니다',
        explanation:
          '모두가 되는 시간을 찾는 방법은 정했지만, 여러 개가 나왔을 때 어떤 것을 먼저 보여 줄지 정하지 않았습니다.',
        record: {
          id: '2-1012',
          time: '10:12',
          kind: 'AI에 보낸 요청',
          text: '모두가 되는 시간을 전부 찾아 줘.',
        },
        criteria: [
          { name: '겹침 판별 기준', points: 34, maxPoints: 50 },
          { name: '결과 고르기', points: 24, maxPoints: 50 },
        ],
      },
      결과물: {
        summary: '겹치는 시간을 정확히 뺐습니다',
        explanation:
          '숨긴 일정에서도 겹치는 시간이 나오지 않았습니다. 하루 종일 비어 있는 사람의 일정은 읽지 못했습니다.',
        record: {
          id: '2-1048',
          time: '10:48',
          kind: '제출한 결과물',
          text: '제출',
        },
        criteria: [
          { name: '후보의 정확성', points: 52, maxPoints: 60 },
          { name: '오류 안내', points: 32, maxPoints: 40 },
        ],
      },
      '리소스 활용': {
        summary: '일정 자료의 형식을 확인했습니다',
        explanation:
          '시간이 두 가지 방식으로 적힌 것을 알아냈습니다. 빈 일정은 나중에야 발견했습니다.',
        record: {
          id: '2-1003',
          time: '10:03',
          kind: '실행한 명령',
          text: 'head -n 10 data/calendars.csv',
        },
        criteria: [
          { name: '자료 확인', points: 33, maxPoints: 50 },
          { name: 'AI 도구 사용', points: 37, maxPoints: 50 },
        ],
      },
      이해도: {
        summary: '겹침을 찾는 방법을 설명했습니다',
        explanation:
          '시작과 끝을 비교하는 방법을 정확히 답했습니다. 사람이 많아졌을 때 걸리는 시간은 답하지 못했습니다.',
        record: {
          id: '2-1055',
          time: '10:55',
          kind: '제출 후 답변',
          text: '제출 후 질문 5개에 답변',
        },
        criteria: [
          { name: '만든 이유', points: 45, maxPoints: 50 },
          { name: '예외 상황의 동작', points: 36, maxPoints: 50 },
        ],
      },
      검증: {
        summary: '확인할 자료를 직접 만들었습니다',
        explanation:
          '30분만 겹치는 일정을 만들어 결과를 확인했습니다. 같은 시각에 끝나고 시작하는 경우는 확인하지 않았습니다.',
        record: {
          id: '2-1036',
          time: '10:36',
          kind: '실행한 명령',
          text: 'npm test',
        },
        criteria: [
          { name: '결과 확인', points: 44, maxPoints: 50 },
          { name: '오류 수정', points: 41, maxPoints: 50 },
        ],
      },
      소통: {
        summary: '피해야 할 시간을 물었습니다',
        explanation:
          '점심시간을 빼야 한다는 것을 물어 알아냈습니다. 후보가 몇 개 필요한지는 묻지 않았습니다.',
        record: {
          id: '2-1007',
          time: '10:07',
          kind: '고객에게 한 질문',
          text: '회의를 잡으면 안 되는 시간이 있나요?',
        },
        criteria: [
          { name: '핵심 질문', points: 44, maxPoints: 50 },
          { name: '빠진 조건 확인', points: 38, maxPoints: 50 },
        ],
      },
    },
    conditions: [
      {
        id: '1',
        text: '점심시간에는 회의를 잡지 않는다',
        result: 'asked',
        explanation:
          '10:07에 “회의를 잡으면 안 되는 시간이 있나요?”라고 물어 알아냈습니다.',
      },
      {
        id: '2',
        text: '후보는 세 개면 충분하다',
        result: 'missed',
        explanation:
          '“후보가 몇 개면 고르기 좋나요?”라고 물어보면 알 수 있었습니다.',
      },
    ],
    records: [
      {
        id: '2-1003',
        time: '10:03',
        kind: 'command',
        text: 'head -n 10 data/calendars.csv',
        skill: '리소스 활용',
      },
      {
        id: '2-1007',
        time: '10:07',
        kind: 'question',
        text: '회의를 잡으면 안 되는 시간이 있나요?',
        skill: '소통',
      },
      {
        id: '2-1012',
        time: '10:12',
        kind: 'instruction',
        text: '모두가 되는 시간을 전부 찾아 줘.',
        skill: '설계',
      },
      {
        id: '2-1013',
        time: '10:13',
        kind: 'file-change',
        text: 'src/schedule.ts',
      },
      {
        id: '2-1036',
        time: '10:36',
        kind: 'command',
        text: 'npm test',
        note: '30분만 겹치는 일정이 빠지는 것을 확인',
        skill: '검증',
      },
      {
        id: '2-1048',
        time: '10:48',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '2-1055',
        time: '10:55',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '6분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
  {
    id: '1',
    problemTitle: '갑자기 사라진 주문을 찾아라',
    date: '12월 11일',
    timeLimitMinutes: 90,
    usedMinutes: 87,
    tool: 'Claude Code, Claude Sonnet 5.6',
    rubricVersion: 1,
    scores: {
      설계: 45,
      결과물: 72,
      '리소스 활용': 60,
      이해도: 77,
      검증: 70,
      소통: 64,
    },
    strength: {
      skill: '이해도',
      score: 77,
      title: '주문이 사라진 이유를 설명했어요',
      description:
        '취소와 재결제가 이어질 때 앞의 주문이 덮어써진다는 것을 자기 말로 답했습니다.',
    },
    improvement: {
      skill: '설계',
      score: 45,
      title: '고치기 전에 원인을 좁혀 주세요',
      description:
        '원인을 찾지 않고 바로 고쳐 달라고 해서 AI가 관련 없는 파일까지 바꿨습니다.',
      suggestion:
        '먼저 주문이 사라지는 조건을 찾아서 알려 줘. 코드는 아직 고치지 마.',
    },
    evidences: {
      설계: {
        summary: '원인을 찾기 전에 고치게 했습니다',
        explanation:
          '주문이 언제 사라지는지 확인하지 않고 수정을 맡겼습니다. 그 뒤로 요청을 네 번 바꿨습니다.',
        record: {
          id: '1-1906',
          time: '19:06',
          kind: 'AI에 보낸 요청',
          text: '주문이 사라지는 문제를 고쳐 줘.',
        },
        criteria: [
          { name: '원인 좁히기', points: 20, maxPoints: 50 },
          { name: '작업 나누기', points: 25, maxPoints: 50 },
        ],
      },
      결과물: {
        summary: '사라진 주문을 대부분 찾았습니다',
        explanation:
          '취소 뒤에 다시 결제한 주문은 찾았습니다. 같은 분에 들어온 주문 두 건은 여전히 하나만 보입니다.',
        record: {
          id: '1-2027',
          time: '20:27',
          kind: '제출한 결과물',
          text: '제출',
        },
        criteria: [
          { name: '목록의 정확성', points: 42, maxPoints: 60 },
          { name: '오류 안내', points: 30, maxPoints: 40 },
        ],
      },
      '리소스 활용': {
        summary: '주문 기록을 늦게 열어 봤습니다',
        explanation:
          '시작하고 38분 뒤에 주문 기록을 확인했습니다. 확인한 뒤에는 원인을 빠르게 찾았습니다.',
        record: {
          id: '1-1938',
          time: '19:38',
          kind: '실행한 명령',
          text: 'grep 취소 data/orders.csv',
        },
        criteria: [
          { name: '자료 확인', points: 28, maxPoints: 50 },
          { name: 'AI 도구 사용', points: 32, maxPoints: 50 },
        ],
      },
      이해도: {
        summary: '원인을 자기 말로 설명했습니다',
        explanation:
          '앞의 주문이 덮어써지는 순서를 정확히 답했습니다. 고친 코드가 다른 화면에 주는 영향은 답하지 못했습니다.',
        record: {
          id: '1-2036',
          time: '20:36',
          kind: '제출 후 답변',
          text: '제출 후 질문 5개에 답변',
        },
        criteria: [
          { name: '만든 이유', points: 42, maxPoints: 50 },
          { name: '예외 상황의 동작', points: 35, maxPoints: 50 },
        ],
      },
      검증: {
        summary: '사라졌던 주문으로 다시 확인했습니다',
        explanation:
          '고객이 말한 주문이 목록에 나오는지 확인했습니다. 다른 주문이 새로 빠지지 않는지는 보지 않았습니다.',
        record: {
          id: '1-2015',
          time: '20:15',
          kind: '실행한 명령',
          text: 'npm test',
        },
        criteria: [
          { name: '결과 확인', points: 38, maxPoints: 50 },
          { name: '오류 수정', points: 32, maxPoints: 50 },
        ],
      },
      소통: {
        summary: '사라진 주문의 예를 물었습니다',
        explanation:
          '주문 번호를 하나 받아 원인을 찾는 데 썼습니다. 언제부터 그랬는지는 묻지 않았습니다.',
        record: {
          id: '1-1931',
          time: '19:31',
          kind: '고객에게 한 질문',
          text: '목록에 없는 주문을 하나 알려 주실 수 있나요?',
        },
        criteria: [
          { name: '핵심 질문', points: 36, maxPoints: 50 },
          { name: '빠진 조건 확인', points: 28, maxPoints: 50 },
        ],
      },
    },
    conditions: [
      {
        id: '1',
        text: '취소한 뒤 다시 결제하면 주문 번호가 그대로다',
        result: 'discovered',
        explanation: '19:38에 주문 기록에서 찾아 반영했습니다.',
      },
      {
        id: '2',
        text: '지난달에 주문 화면을 바꾼 뒤부터 생긴 일이다',
        result: 'missed',
        explanation:
          '“언제부터 이런 일이 있었나요?”라고 물어보면 알 수 있었습니다.',
      },
    ],
    records: [
      {
        id: '1-1906',
        time: '19:06',
        kind: 'instruction',
        text: '주문이 사라지는 문제를 고쳐 줘.',
        skill: '설계',
      },
      {
        id: '1-1908',
        time: '19:08',
        kind: 'file-change',
        text: 'src/order-list.ts',
      },
      {
        id: '1-1931',
        time: '19:31',
        kind: 'question',
        text: '목록에 없는 주문을 하나 알려 주실 수 있나요?',
        skill: '소통',
      },
      {
        id: '1-1938',
        time: '19:38',
        kind: 'command',
        text: 'grep 취소 data/orders.csv',
        skill: '리소스 활용',
      },
      {
        id: '1-2015',
        time: '20:15',
        kind: 'command',
        text: 'npm test',
        note: '사라졌던 주문이 목록에 나오는 것을 확인',
        skill: '검증',
      },
      {
        id: '1-2027',
        time: '20:27',
        kind: 'submission',
        text: '제출',
        skill: '결과물',
      },
      {
        id: '1-2036',
        time: '20:36',
        kind: 'answers',
        text: '제출 후 질문 5개에 답변',
        note: '9분 동안 답했습니다',
        skill: '이해도',
      },
    ],
  },
];

export function findSampleReport(id: string): PracticeReport | undefined {
  return sampleReports.find((report) => report.id === id);
}
