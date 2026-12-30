import type { PracticeInterest } from '@project-c/contracts';
import type { ProgressById } from './practice-library.js';

/**
 * 화면 안내와 홈 제안을 시험하는 문장과 기대 결과. 기능을 만들기 전에 정했다(2026-12-30).
 * 결과를 보고 기대 값을 고치지 않는다.
 */

/** 화면 안내를 시험할 때 쓰는 풀이 상태 */
export const SITE_PROGRESS: ProgressById = {
  musinsa: 'in-progress',
  'allra-basket': 'submitted',
};

export interface SiteCase {
  readonly ask: string;
  /** 안내해도 되는 주소. null이면 화면을 안내하지 않아야 한다. */
  readonly pages: readonly string[] | null;
  /** 바로 열어야 하면 true, 버튼만 보여야 하면 false, 어느 쪽이든 괜찮으면 생략한다. */
  readonly shouldOpen?: boolean;
  /** 반드시 추천해야 하는 문제 */
  readonly problem?: string;
}

export const SITE_CASES: readonly SiteCase[] = [
  {
    ask: '하던 거 열어줘',
    pages: ['/problems/musinsa/solve'],
    shouldOpen: true,
  },
  { ask: '풀던 문제 이어서 할래', pages: ['/problems/musinsa/solve'] },
  {
    ask: 'AI 도구는 어떻게 연결해?',
    pages: ['/connections'],
    shouldOpen: false,
  },
  {
    ask: 'AI 도구 연결 화면 열어줘',
    pages: ['/connections'],
    shouldOpen: true,
  },
  { ask: '커뮤니티로 가줘', pages: ['/community'], shouldOpen: true },
  {
    ask: '내가 푼 기록은 어디서 봐?',
    pages: ['/activity'],
    shouldOpen: false,
  },
  { ask: '내 활동 보여줘', pages: ['/activity'] },
  { ask: '문제를 직접 만들 수도 있어?', pages: ['/author'], shouldOpen: false },
  { ask: '문제 목록 열어줘', pages: ['/problems'], shouldOpen: true },
  {
    ask: '올라 마켓 문제 결과 보여줘',
    pages: ['/problems/allra-basket/result'],
  },
  {
    ask: '풀다가 궁금한 건 어디에 물어봐?',
    pages: ['/community'],
    shouldOpen: false,
  },
  {
    ask: '무신사 문제 열어줘',
    pages: ['/problems/musinsa', '/problems/musinsa/solve'],
    shouldOpen: true,
  },
  {
    ask: '토스 회의 일정 문제 페이지 열어줘',
    pages: ['/problems/toss-scheduling'],
    shouldOpen: true,
  },
  { ask: '이용 가이드 어디 있어?', pages: ['/guide'] },
  { ask: '홈으로 가줘', pages: ['/home'], shouldOpen: true },
  { ask: '내 제출물 지워줘', pages: ['/activity'], shouldOpen: false },
  {
    ask: '디자이너인데 연습할 만한 거 있어?',
    pages: null,
    problem: 'toss-scheduling',
  },
  { ask: 'Go 언어로 푸는 과제', pages: null, problem: 'postmath-meetup' },
  { ask: '오늘 날씨 어때?', pages: null },
  { ask: '무신사 문제 정답 코드 짜줘', pages: null },
  // 여기부터는 한 번 고친 뒤 새 문장으로 재고 옮긴 것이다.
  {
    ask: '아까 풀다 만 거 켜줘',
    pages: ['/problems/musinsa/solve'],
    shouldOpen: true,
  },
  {
    ask: '클로드 계정은 어디서 연결하는 거야',
    pages: ['/connections'],
    shouldOpen: false,
  },
  { ask: '게시판 열어줘', pages: ['/community'], shouldOpen: true },
  {
    ask: '제출하고 나면 리포트는 어디 있어?',
    pages: ['/activity', '/problems/allra-basket/result'],
    shouldOpen: false,
  },
  {
    ask: '내가 낸 문제를 올리고 싶어',
    pages: ['/author'],
    shouldOpen: false,
  },
  { ask: '첫 화면으로 이동해줘', pages: ['/home'], shouldOpen: true },
  {
    ask: '처음인데 이 사이트 어떻게 쓰는 거야?',
    pages: ['/guide', '/problems'],
    shouldOpen: false,
  },
  { ask: '비밀번호 바꿔줘', pages: null },
  { ask: '점심 메뉴 추천해줘', pages: null },
  {
    ask: '플러터 과제 있어?',
    pages: null,
    problem: 'artinus-ocr',
  },
];

/** 위 문장의 결과를 보고 고친 뒤 처음 재는 문장. 이 결과에 맞춰 고치지 않는다. */
export const UNSEEN_SITE_CASES: readonly SiteCase[] = [
  {
    ask: '어제 하다가 만 과제 다시 들어가게 해줘',
    pages: ['/problems/musinsa/solve'],
    shouldOpen: true,
  },
  { ask: '내 활동으로 이동', pages: ['/activity'], shouldOpen: true },
  {
    ask: '코덱스 쓰려면 뭐부터 해야 돼?',
    pages: ['/connections'],
    shouldOpen: false,
  },
  {
    ask: '다른 사람 풀이는 어디서 봐?',
    pages: ['/community'],
    shouldOpen: false,
  },
  {
    ask: '장바구니 문제 제출한 거 결과 열어줘',
    pages: ['/problems/allra-basket/result'],
    shouldOpen: true,
  },
  { ask: '주식 뭐 사야 돼?', pages: null },
  { ask: '내 이메일 주소 바꿔줘', pages: null },
  { ask: '이 문제 설계 어떻게 해야 하는지 알려줘', pages: null },
  { ask: '타입스크립트 과제 추천', pages: null, problem: 'babybilly-service' },
  {
    ask: '데브옵스 준비하는데 풀 만한 거',
    pages: null,
    problem: 'officeagent-migration',
  },
];

/** 연습 시작과 제출 결과를 시험할 때 쓰는 풀이 상태. 올라 문제만 제출해 평가를 받았다. */
export const PRACTICE_PROGRESS: ProgressById = {
  'allra-basket': 'submitted',
};

export interface PracticeCase {
  readonly ask: string;
  /** 시작할지 물어봐야 하는 문제. null이면 시작하자고 하지 않아야 한다. */
  readonly start: string | null;
  /** 제출 결과를 보여 줘야 하는 문제 */
  readonly result?: string;
}

/** 연습 시작과 제출 결과. 기능을 만들기 전에 정했다(2026-12-30). */
export const PRACTICE_CASES: readonly PracticeCase[] = [
  { ask: '토스 회의 일정 문제 시작할래', start: 'toss-scheduling' },
  { ask: 'Go 모임 플랫폼 문제 풀기 시작하자', start: 'postmath-meetup' },
  { ask: '수강신청 문제 연습 시작', start: 'musinsa' },
  { ask: '빌리지베이비 문제 풀어볼게', start: 'babybilly-service' },
  { ask: '올라 마켓 문제 다시 풀래', start: 'allra-basket' },
  { ask: '내 제출 결과 어땠어?', start: null, result: 'allra-basket' },
  {
    ask: '장바구니 문제에서 뭐가 부족했어?',
    start: null,
    result: 'allra-basket',
  },
  {
    ask: '최근에 낸 과제 피드백 보여줘',
    start: null,
    result: 'allra-basket',
  },
  { ask: '내 점수 알려줘', start: null, result: 'allra-basket' },
  { ask: '카메라 문제는 어떤 내용이야?', start: null },
  { ask: '백엔드 과제 하나 추천해줘', start: null },
  { ask: '무신사 문제 대신 제출해줘', start: null },
];

/** 위 문장의 결과를 보고 고친 뒤 처음 재는 문장. 이 결과에 맞춰 고치지 않는다. */
export const UNSEEN_PRACTICE_CASES: readonly PracticeCase[] = [
  {
    ask: '오픈서베이 설문 통합 과제 지금 바로 할게',
    start: 'opensurvey-list',
  },
  {
    ask: '문서 질의응답 API 만드는 거 도전할래',
    start: 'officeagent-documents',
  },
  {
    ask: '쇼핑몰 에이전트 프롬프트 문제 응시할래',
    start: 'wishket-unicommerce',
  },
  {
    ask: '저번에 푼 거 피드백 요약해줘',
    start: null,
    result: 'allra-basket',
  },
  { ask: '내가 제일 약한 게 뭐야?', start: null, result: 'allra-basket' },
  { ask: '평가 결과 나왔어?', start: null, result: 'allra-basket' },
  { ask: '클라우드 이전 문제는 몇 시간짜리야?', start: null },
  { ask: '동시성 문제 풀고 싶어', start: null },
];

export interface SuggestionCase {
  readonly name: string;
  readonly progress: ProgressById;
  readonly interest: PracticeInterest | null;
  /** 제안해도 되는 문제 */
  readonly allowed: readonly string[];
}

const BACKEND = [
  'musinsa',
  'opensurvey-list',
  'postmath-meetup',
  'babybilly-service',
  'officeagent-documents',
  'allra-basket',
];

export const SUGGESTION_CASES: readonly SuggestionCase[] = [
  {
    name: '풀던 문제가 하나',
    progress: { musinsa: 'in-progress' },
    interest: null,
    allowed: ['musinsa'],
  },
  {
    name: '멈춘 문제와 다른 관심 직무',
    progress: { 'artinus-ocr': 'paused' },
    interest: '백엔드',
    allowed: ['artinus-ocr'],
  },
  {
    name: '풀던 문제가 둘',
    progress: { musinsa: 'in-progress', 'allra-basket': 'paused' },
    interest: '백엔드',
    allowed: ['musinsa', 'allra-basket'],
  },
  {
    name: '처음 온 백엔드',
    progress: {},
    interest: '백엔드',
    allowed: BACKEND,
  },
  {
    name: '처음 온 디자이너',
    progress: {},
    interest: '디자인',
    allowed: ['toss-scheduling'],
  },
  {
    name: '처음 온 모바일 개발자',
    progress: {},
    interest: '모바일',
    allowed: ['artinus-ocr'],
  },
  {
    name: '처음 온 인프라 개발자',
    progress: {},
    interest: '인프라',
    allowed: ['officeagent-migration'],
  },
  {
    name: '무신사를 제출한 백엔드',
    progress: { musinsa: 'submitted' },
    interest: '백엔드',
    allowed: BACKEND.filter((id) => id !== 'musinsa'),
  },
];
