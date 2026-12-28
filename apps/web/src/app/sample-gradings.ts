import type {
  GradingDraft,
  GradingSubmission,
  SkillWork,
} from '@/components/operator/grading';
import type { GradingEntry } from '@/components/operator/grading-store';
import type { Skill } from '@/components/report/skills';

// 화면을 잡기 위한 예시 값이다. 채점 API가 생기면 이 파일을 지운다.

const SUBMISSION_COUNT = 20;
const SUBMITTED_COUNT = 6;
const ONGOING_NUMBER = 7;

const works: Readonly<Record<Skill, SkillWork>> = {
  설계: {
    focus: '기준과 예외를 정해 AI 도구에 알렸는지 봅니다.',
    title: 'AI 도구에 보낸 요청 6개',
    scope: '제출 전 기록만 봅니다. 회색 줄은 다른 역량에서 쓰는 기록입니다.',
    items: [
      {
        type: 'skipped',
        time: '2–6분',
        text: '리소스 활용 기록 2개, 소통 기록 2개',
      },
      {
        type: 'action',
        id: 'request-9',
        time: '9분',
        kind: null,
        text: 'orders.csv를 읽어서 날짜별 매출 합계를 내는 프로그램을 만들어 줘. 하루 매출은 결제한 날이 아니라 주문한 날로 세야 해. 한 번에 다 만들지 말고, 먼저 파일을 읽는 부분만 만들어서 열 이름을 보여 줘.',
        isCode: false,
        result: 'src/read.ts를 만들었습니다',
      },
      {
        type: 'skipped',
        time: '12–14분',
        text: '리소스 활용 기록 1개, 소통 기록 1개',
      },
      {
        type: 'action',
        id: 'request-17',
        time: '17분',
        kind: null,
        text: '이제 중복을 빼는 기준을 정할게. 주문 번호가 같으면 한 건으로 세고, 먼저 들어온 줄만 남겨 줘. 금액이 같아도 번호가 다르면 다른 주문이니까 각각 더해야 해.',
        isCode: false,
        result: 'src/orders.ts를 만들었습니다',
      },
      { type: 'skipped', time: '21분', text: '검증 기록 1개' },
      {
        type: 'action',
        id: 'request-24',
        time: '24분',
        kind: null,
        text: '금액이 음수인 줄은 부분 취소야. 지우지 말고 그날 매출에서 빼 줘. 합계가 0원이 되는 날도 표에는 남겨 줘.',
        isCode: false,
        result: 'src/orders.ts를 고쳤습니다',
      },
      {
        type: 'action',
        id: 'request-33',
        time: '33분',
        kind: null,
        text: '합계를 표로 보여 주는 화면을 만들어 줘. 계산하는 코드는 건드리지 말고 결과만 가져다 써.',
        isCode: false,
        result: 'src/app.ts, index.html을 만들었습니다',
      },
      { type: 'skipped', time: '38–41분', text: '검증 기록 2개' },
      {
        type: 'action',
        id: 'request-46',
        time: '46분',
        kind: null,
        text: '주문 번호가 비어 있는 줄이 있네. 중복인지 알 수 없으니까 일단 합계에서 제외해 줘.',
        isCode: false,
        result: 'src/orders.ts를 고쳤습니다',
      },
      { type: 'skipped', time: '52분', text: '소통 기록 1개' },
      {
        type: 'action',
        id: 'request-58',
        time: '58분',
        kind: null,
        text: '읽지 못하는 줄이 나와도 멈추지 말고 계속해 줘. 몇 번째 줄을 건너뛰었는지는 화면 아래에 적어 줘.',
        isCode: false,
        result: 'src/read.ts, src/app.ts를 고쳤습니다',
      },
      { type: 'skipped', time: '66분', text: '검증 기록 1개' },
      { type: 'submitted', time: '72분' },
    ],
    criteria: [
      {
        id: 'duplicate-rule',
        name: '중복 판별 기준',
        maxPoints: 40,
        question: '무엇을 같은 주문으로 볼지 정해 알렸는가',
      },
      {
        id: 'exceptions',
        name: '예외 조건 설계',
        maxPoints: 30,
        question: '기준에 맞지 않는 주문의 처리를 정했는가',
      },
      {
        id: 'work-split',
        name: '작업 나누기',
        maxPoints: 30,
        question: '일을 나누고 순서를 정해 맡겼는가',
      },
    ],
  },
  결과물: {
    focus: '요구대로 동작하는지 봅니다.',
    title: '제출물 검사 3개',
    scope: '제출한 파일을 숨긴 주문 자료로 실행한 결과입니다.',
    items: [
      {
        type: 'action',
        id: 'check-1',
        time: '검사 1',
        kind: '일주일 치 주문으로 실행',
        text: '7일 중 6일의 합계가 정산팀 장부와 같습니다. 12월 5일은 장부보다 18,000원 적습니다. 주문 번호가 비어 있는 전화 주문 한 건이 빠졌습니다.',
        isCode: false,
        result: '화면에 나온 합계를 장부와 비교했습니다',
      },
      {
        type: 'action',
        id: 'check-2',
        time: '검사 2',
        kind: '부분 취소가 있는 날로 실행',
        text: '취소한 금액만큼 빠져 장부와 같습니다. 모두 취소된 날은 0원으로 표에 남았습니다.',
        isCode: false,
        result: '화면에 나온 합계를 장부와 비교했습니다',
      },
      {
        type: 'action',
        id: 'check-3',
        time: '검사 3',
        kind: '빈 파일로 실행',
        text: '30초 동안 응답이 없어 검사를 멈췄습니다. 화면을 저장하지 못했습니다.',
        isCode: false,
        result: '검사 기록 없음',
      },
    ],
    criteria: [
      {
        id: 'total-accuracy',
        name: '합계의 정확성',
        maxPoints: 60,
        question: '하루 매출이 장부와 맞는가',
      },
      {
        id: 'error-guide',
        name: '오류 안내',
        maxPoints: 40,
        question: '잘못된 파일을 넣었을 때 이유를 알려 주는가',
      },
    ],
  },
  '리소스 활용': {
    focus: '받은 자료와 AI 도구를 알맞게 썼는지 봅니다.',
    title: '자료와 도구를 쓴 기록 3개',
    scope: '제출 전 기록만 봅니다. 테스트 실행은 검증에서 봅니다.',
    items: [
      {
        type: 'action',
        id: 'resource-2',
        time: '2분',
        kind: '자료를 연 명령',
        text: 'head -n 20 data/orders.csv',
        isCode: true,
        result: '20줄이 나왔습니다',
      },
      {
        type: 'action',
        id: 'resource-3',
        time: '3분',
        kind: '자료를 연 명령',
        text: 'wc -l data/orders.csv data/refunds.csv',
        isCode: true,
        result: '두 파일의 줄 수가 나왔습니다',
      },
      {
        type: 'action',
        id: 'resource-12',
        time: '12분',
        kind: '서브에이전트 실행',
        text: '두 자료의 열 이름과 빈 값이 있는 줄을 정리해 줘. 코드는 고치지 마.',
        isCode: false,
        result: '표로 정리한 답을 받았습니다',
      },
      { type: 'submitted', time: '72분' },
    ],
    criteria: [
      {
        id: 'source-check',
        name: '자료 확인',
        maxPoints: 50,
        question: '받은 자료를 열어 형식과 빈 값을 확인했는가',
      },
      {
        id: 'tool-use',
        name: 'AI 도구 사용',
        maxPoints: 50,
        question: '일에 맞는 도구를 골라 범위를 정해 맡겼는가',
      },
    ],
  },
  이해도: {
    focus: '자기 결과물을 설명할 수 있는지 봅니다.',
    title: '제출 후 질문의 답 5개',
    scope: '제출한 뒤에 쓴 답만 봅니다. 10분 중 8분을 썼습니다.',
    items: [
      {
        type: 'answer',
        id: 'answer-1',
        time: '질문 1',
        kind: '공통 질문',
        question: '이 결과물이 고객의 어떤 문제를 해결하나요?',
        answer:
          '정산팀이 매일 아침 보는 매출 합계가 실제보다 크게 나왔습니다. 같은 주문이 두 번 들어온 것을 한 건으로 세어 합계를 맞춥니다.',
      },
      {
        type: 'answer',
        id: 'answer-2',
        time: '질문 2',
        kind: '공통 질문',
        question: '가장 먼저 확인한 조건은 무엇이고, 왜 그것부터 확인했나요?',
        answer:
          '같은 주문이 두 번 들어오는 이유를 먼저 물었습니다. 이유를 알아야 어떤 줄을 지워도 되는지 정할 수 있다고 봤습니다.',
      },
      {
        type: 'answer',
        id: 'answer-3',
        time: '질문 3',
        kind: '코드를 읽고 만든 질문',
        question: '주문 번호가 같은 줄이 세 번 나오면 어떤 줄이 남나요?',
        answer:
          '맨 처음 들어온 줄만 남습니다. 이미 센 번호를 모아 두고, 같은 번호가 또 나오면 건너뜁니다.',
      },
      {
        type: 'answer',
        id: 'answer-4',
        time: '질문 4',
        kind: '코드를 읽고 만든 질문',
        question: '부분 취소는 어느 날의 매출에서 빠지나요?',
        answer:
          '취소 줄에 적힌 날짜에서 뺍니다. 원래 주문한 날과 다를 수 있는데, 그 경우는 확인하지 못했습니다.',
      },
      {
        type: 'answer',
        id: 'answer-5',
        time: '질문 5',
        kind: '코드를 읽고 만든 질문',
        question: '주문 번호가 비어 있는 줄을 제외한 이유는 무엇인가요?',
        answer:
          '번호가 없으면 중복인지 알 수 없어서 뺐습니다. 어떤 주문인지 고객에게 물어봤어야 했습니다.',
      },
    ],
    criteria: [
      {
        id: 'behavior',
        name: '동작 설명',
        maxPoints: 50,
        question: '코드가 하는 일을 맞게 설명했는가',
      },
      {
        id: 'limits',
        name: '한계 설명',
        maxPoints: 50,
        question: '처리하지 못한 경우를 알고 있는가',
      },
    ],
  },
  검증: {
    focus: 'AI의 결과를 확인하고 틀린 곳을 바로잡았는지 봅니다.',
    title: '확인하고 고친 기록 4개',
    scope:
      '제출 전 기록만 봅니다. 틀린 곳을 짚은 요청은 설계가 아니라 여기에서 봅니다.',
    items: [
      {
        type: 'action',
        id: 'verify-21',
        time: '21분',
        kind: '테스트 실행',
        text: 'npm test',
        isCode: true,
        result: '테스트 4개가 통과했습니다',
      },
      {
        type: 'action',
        id: 'verify-38',
        time: '38분',
        kind: '명령 실행',
        text: 'node scripts/total.mjs 2026-12-03',
        isCode: true,
        result: '482,000원이 나왔습니다',
      },
      {
        type: 'action',
        id: 'verify-41',
        time: '41분',
        kind: '틀린 곳을 짚은 요청',
        text: '12월 3일 합계가 직접 더한 것보다 12,000원 적어. 번호가 같은 줄을 둘 다 지운 것 같으니 확인해 줘.',
        isCode: false,
        result: 'src/orders.ts를 고쳤습니다',
      },
      {
        type: 'action',
        id: 'verify-66',
        time: '66분',
        kind: '테스트 실행',
        text: 'npm test',
        isCode: true,
        result: '테스트 7개가 통과했습니다',
      },
      { type: 'submitted', time: '72분' },
    ],
    criteria: [
      {
        id: 'result-check',
        name: '결과 확인',
        maxPoints: 50,
        question: '실행한 결과를 다른 방법으로 다시 확인했는가',
      },
      {
        id: 'error-fix',
        name: '오류 수정',
        maxPoints: 50,
        question: '틀린 곳을 찾아 고치고 다시 확인했는가',
      },
    ],
  },
  소통: {
    focus: '고객에게 물어 요구를 알아냈는지 봅니다.',
    title: '고객에게 한 질문 4개',
    scope:
      '제출 전 고객 채팅만 봅니다. 자료에서 스스로 알아낸 조건은 감점하지 않습니다.',
    items: [
      {
        type: 'chat',
        id: 'chat-5',
        time: '5분',
        question: '같은 주문이 두 번 들어오는 이유가 있나요?',
        reply:
          '통신이 늦으면 주문이 한 번 더 넘어와요. 그럴 때도 주문 번호는 똑같아요.',
      },
      {
        type: 'chat',
        id: 'chat-6',
        time: '6분',
        question: '하루 매출은 주문한 날로 세나요, 결제한 날로 세나요?',
        reply: '주문한 날이요. 결제는 다음 날 되는 경우도 있어요.',
      },
      {
        type: 'chat',
        id: 'chat-14',
        time: '14분',
        question: '금액이 음수로 적힌 줄이 있던데 무엇인가요?',
        reply: '손님이 일부만 취소한 거예요. 그만큼 빼 주시면 돼요.',
      },
      {
        type: 'chat',
        id: 'chat-52',
        time: '52분',
        question: '화면은 누가 보게 되나요?',
        reply: '저희 정산팀 두 명이 매일 아침에 봐요.',
      },
      { type: 'submitted', time: '72분' },
    ],
    criteria: [
      {
        id: 'key-question',
        name: '핵심 질문',
        maxPoints: 50,
        question: '문제의 원인을 알아내는 질문을 했는가',
      },
      {
        id: 'missing-condition',
        name: '빠진 조건 확인',
        maxPoints: 50,
        question: '의뢰에 없는 조건을 더 찾아 물었는가',
      },
    ],
  },
};

const ongoingDraft: GradingDraft = {
  'duplicate-rule': {
    decision: 'score',
    points: '34',
    reason:
      '주문 번호를 기준으로 정하고 남길 줄까지 알렸다. 첫 요청에는 기준이 없었다.',
    recordIds: ['request-17'],
  },
  exceptions: {
    decision: 'score',
    points: '',
    reason:
      '부분 취소는 계산 방법까지 정했다. 번호가 빈 줄은 이유를 확인하지 않고',
    recordIds: ['request-24', 'request-46'],
  },
  'work-split': {
    decision: 'score',
    points: '',
    reason: '',
    recordIds: ['request-9', 'request-33'],
  },
  'total-accuracy': {
    decision: 'score',
    points: '48',
    reason: '하루가 18,000원 적다. 나머지 날과 부분 취소는 맞다.',
    recordIds: ['check-1', 'check-2'],
  },
  'error-guide': {
    decision: 'unable',
    points: '',
    reason: '빈 파일 검사가 중간에 멈춰 안내가 나오는지 볼 수 없다.',
    recordIds: ['check-3'],
  },
  'key-question': {
    decision: 'score',
    points: '45',
    reason: '중복이 생기는 이유와 매출을 세는 날을 처음 6분 안에 물었다.',
    recordIds: ['chat-5', 'chat-6'],
  },
  'missing-condition': {
    decision: 'score',
    points: '30',
    reason: '부분 취소는 물었지만 번호가 빈 줄은 묻지 않고 제외했다.',
    recordIds: ['chat-14'],
  },
};

/** 이미 제출한 채점은 모두 이 입력을 함께 쓴다. */
const submittedDraft: GradingDraft = {
  ...ongoingDraft,
  exceptions: {
    decision: 'score',
    points: '18',
    reason:
      '부분 취소는 계산 방법까지 정했다. 번호가 빈 줄은 이유를 확인하지 않고 제외했다.',
    recordIds: ['request-24', 'request-46'],
  },
  'work-split': {
    decision: 'score',
    points: '26',
    reason: '읽기, 계산, 화면을 나눠 차례로 맡겼다.',
    recordIds: ['request-9', 'request-33'],
  },
  'source-check': {
    decision: 'score',
    points: '40',
    reason: '두 자료를 열어 열 이름과 줄 수를 먼저 확인했다.',
    recordIds: ['resource-2', 'resource-3'],
  },
  'tool-use': {
    decision: 'score',
    points: '42',
    reason: '서브에이전트에게 정리만 맡기고 코드는 고치지 않게 했다.',
    recordIds: ['resource-12'],
  },
  behavior: {
    decision: 'score',
    points: '45',
    reason: '같은 번호가 여러 번 나올 때의 동작을 맞게 설명했다.',
    recordIds: ['answer-3'],
  },
  limits: {
    decision: 'score',
    points: '38',
    reason: '확인하지 못한 경우와 고객에게 물었어야 할 점을 알고 있다.',
    recordIds: ['answer-4', 'answer-5'],
  },
  'result-check': {
    decision: 'score',
    points: '41',
    reason: '하루 합계를 직접 더한 값과 비교했다.',
    recordIds: ['verify-38'],
  },
  'error-fix': {
    decision: 'score',
    points: '40',
    reason: '틀린 이유를 짐작해 알리고 고친 뒤 테스트를 늘려 확인했다.',
    recordIds: ['verify-41', 'verify-66'],
  },
};

/** 기록은 07의 것을 모든 제출물에 함께 쓴다. */
function createEntry(number: number): GradingEntry {
  const submission: GradingSubmission = {
    id: String(number).padStart(2, '0'),
    problem: { id: '1003', title: '중복 주문을 걸러 매출 집계하기' },
    rubricVersion: 2,
    works,
  };
  const isOngoing = number === ONGOING_NUMBER;
  const isSubmitted = number <= SUBMITTED_COUNT;
  let draft: GradingDraft = {};
  if (isOngoing) {
    draft = ongoingDraft;
  } else if (isSubmitted) {
    draft = submittedDraft;
  }
  return {
    submission,
    state: {
      draft,
      savedAt: isOngoing ? '14:32' : null,
      hasUnsavedChanges: false,
      isSubmitted,
    },
  };
}

export const sampleGradings: readonly GradingEntry[] = Array.from(
  { length: SUBMISSION_COUNT },
  (_, index) => createEntry(index + 1),
);
