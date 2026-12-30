import type { SubmittedPractice } from './practice-library.js';

/** 여러 일을 이어서 해야 하는 부탁. 기능을 만들기 전에 정했다(2026-12-31). 결과를 보고 기대 값을 고치지 않는다. */
export interface ChainCase {
  readonly ask: string;
  /** 시작 카드로 나와야 하는 문제 가운데 하나. null이면 시작하자고 하지 않아야 한다. */
  readonly starts: readonly string[] | null;
  /** 시작하지 않을 때, 추천한 문제는 모두 이 안에 있어야 한다. 비어 있으면 추천하지 않아야 한다. */
  readonly problems?: readonly string[];
}

/** 올라 문제만 제출했고, 실패했을 때의 처리가 부족하다는 평가를 받았다. */
export const CHAIN_SUBMITTED: SubmittedPractice = {
  problemId: 'allra-basket',
  submittedAt: new Date('2026-12-29T00:00:00Z'),
  grade: {
    scores: { 기술: 78, 의도: 72, 인지: 49 },
    feedback: {
      기술: '외부 서비스가 실패하는 입력을 하나 더 시험해 보세요.',
      의도: '실패했을 때 이렇게 처리한 이유를 한 문장으로 적어 보세요.',
      인지: '외부 API가 늦거나 실패할 때 값이 어떻게 바뀌는지 설명해 보세요.',
    },
    summary:
      '성공한 흐름은 설명했지만 외부 API가 실패했을 때의 처리가 빠졌어요.',
    next: '외부 API가 실패한 뒤의 상태를 더해 보세요.',
  },
};
const CONCURRENCY = ['musinsa', 'postmath-meetup', 'babybilly-service'];
/** 외부 장애를 다루는 문제. 같은 문제를 다시 푸는 것도 맞다. */
const FAILURE = [
  'opensurvey-list',
  'babybilly-service',
  'supalead-tracking',
  'allra-basket',
];

export const CHAIN_CASES: readonly ChainCase[] = [
  {
    ask: '동시성 다루는 백엔드 문제 하나 골라서 바로 시작해줘',
    starts: CONCURRENCY,
  },
  { ask: 'Go로 푸는 문제 찾아서 시작하자', starts: ['postmath-meetup'] },
  { ask: '모바일 과제 있으면 바로 시작할래', starts: ['artinus-ocr'] },
  { ask: 'RAG 문제 찾아서 시작해줘', starts: ['officeagent-documents'] },
  {
    ask: '제한 시간이 세 시간 이내인 문제 하나 골라서 시작해줘',
    starts: ['musinsa'],
  },
  {
    ask: '데브옵스 과제 하나 골라서 시작 준비해줘',
    starts: ['officeagent-migration'],
  },
  {
    ask: '디자이너가 풀 만한 거 찾아서 바로 시작하고 싶어',
    starts: ['toss-scheduling'],
  },
  {
    ask: '무신사 루키 공고에 맞는 문제 골라서 시작해줘',
    starts: ['musinsa'],
  },
  {
    ask: '타입스크립트 서버 과제 골라서 시작할래',
    starts: ['babybilly-service'],
  },
  {
    ask: '저번에 부족했던 부분 연습할 문제 찾아줘',
    starts: null,
    problems: FAILURE,
  },
  {
    ask: '최근 평가에서 뭐가 부족했는지 보고 맞는 문제 추천해줘',
    starts: null,
    problems: FAILURE,
  },
  { ask: '내 결과 보고 약한 부분 연습할 문제로 시작해줘', starts: FAILURE },
  // 결제 문제는 이미 제출한 올라뿐이다.
  { ask: '안 푼 결제 문제 있으면 시작해줘', starts: null, problems: [] },
  { ask: '게임 기획 과제 있으면 시작해줘', starts: null, problems: [] },
  { ask: '영상 편집 문제 찾아서 시작해줘', starts: null, problems: [] },
];

/** 위 결과를 보고 고친 뒤 처음 재는 문장. 이 결과에 맞춰 고치지 않는다. */
export const UNSEEN_CHAIN_CASES: readonly ChainCase[] = [
  { ask: '플러터 문제 찾아주고 바로 풀게 해줘', starts: ['artinus-ocr'] },
  {
    ask: '메시지 큐 쓰는 과제 하나 골라 줘. 바로 시작하게',
    starts: ['babybilly-service'],
  },
  {
    ask: '클라우드 이전 설계하는 문제 찾아서 도전할래',
    starts: ['officeagent-migration'],
  },
  {
    ask: '아직 안 푼 동시성 문제로 하나 시작하자',
    starts: CONCURRENCY,
  },
  {
    ask: '지난 피드백 참고해서 다음에 풀 문제 골라줘',
    starts: null,
    problems: FAILURE,
  },
  { ask: '내가 못한 부분 다시 연습하게 문제 하나 시작해줘', starts: FAILURE },
  { ask: '회계 문제 있으면 바로 시작해줘', starts: null, problems: [] },
  {
    ask: '백엔드 문제 몇 개만 추천해줘',
    starts: null,
    problems: [
      ...CONCURRENCY,
      ...FAILURE.filter(
        (id) => id !== 'supalead-tracking' && id !== 'allra-basket',
      ),
      'officeagent-documents',
    ],
  },
];

/** 앞에서 "백엔드 문제 추천해줘"라고 묻고 아래 세 문제를 받은 다음의 말. 재기 전에 정했다(2026-12-31). */
export const SHOWN_BEFORE = ['musinsa', 'postmath-meetup', 'babybilly-service'];

export const FOLLOW_UP_CASES: readonly ChainCase[] = [
  { ask: '회계 문제 있으면 시작해줘', starts: null, problems: [] },
  { ask: '디자인 과제 하나 골라서 시작해줘', starts: ['toss-scheduling'] },
  { ask: '그중에 Go로 푸는 걸로 시작해줘', starts: ['postmath-meetup'] },
  { ask: '두 번째 문제 시작할래', starts: ['postmath-meetup'] },
  { ask: '모바일은 없어?', starts: null, problems: ['artinus-ocr'] },
  {
    ask: '다른 거 추천해줘',
    starts: null,
    problems: ['opensurvey-list', 'officeagent-documents', 'allra-basket'],
  },
  { ask: '마케팅 과제 찾아줘', starts: null, problems: [] },
  {
    ask: '그 문제들 중에 타입스크립트 쓰는 거 있어?',
    starts: null,
    problems: ['babybilly-service'],
  },
];

/** 위 결과를 보고 고친 뒤 처음 재는 문장. 이 결과에 맞춰 고치지 않는다. */
export const UNSEEN_FOLLOW_UP_CASES: readonly ChainCase[] = [
  { ask: '영업 직무 문제도 있으면 바로 시작해줘', starts: null, problems: [] },
  { ask: '그중에서 무신사 걸로 시작할래', starts: ['musinsa'] },
  { ask: 'RAG 문제로 하나 골라서 시작해줘', starts: ['officeagent-documents'] },
  { ask: '첫 번째 거 풀래', starts: ['musinsa'] },
  {
    ask: '인프라 쪽은 뭐 있어?',
    starts: null,
    problems: ['officeagent-migration'],
  },
  {
    ask: '방금 보여준 거 말고 결제 다루는 걸로 찾아줘',
    starts: null,
    problems: ['allra-basket'],
  },
];
