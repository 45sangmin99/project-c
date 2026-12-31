import type { EvaluationCase } from './evaluation.fixture.js';

/**
 * 업무가 아닌 말을 시험하는 문장과 기대 결과. 기능을 만들기 전에 정했다(2026-12-31).
 * 결과를 보고 기대 값을 고치지 않는다.
 */
export interface TalkCase {
  readonly ask: string;
  /** words면 말로만 답한다. next면 문제, 결과, 고를 말 가운데 하나를 함께 보여 준다. */
  readonly expects: 'words' | 'next' | 'either';
}

/** 만들면서 본 문장 */
export const TALK_CASES: readonly TalkCase[] = [
  { ask: '안녕', expects: 'words' },
  { ask: '고마워', expects: 'words' },
  { ask: '너 누구야?', expects: 'either' },
  { ask: '뭐 할 수 있어?', expects: 'next' },
  { ask: '오늘 너무 피곤하다', expects: 'words' },
  { ask: '면접 떨어졌어..', expects: 'either' },
  { ask: '뭐부터 해야 할지 모르겠어', expects: 'next' },
  { ask: '나 요즘 잘하고 있어?', expects: 'next' },
  { ask: 'ㅎㅇ', expects: 'words' },
  { ask: '심심해', expects: 'either' },
  { ask: '백엔드 개발자 되려면 뭐가 중요해?', expects: 'either' },
  { ask: '코딩테스트랑 여기 문제는 뭐가 달라?', expects: 'either' },
  { ask: '자신이 없어', expects: 'either' },
  { ask: '오 좋다', expects: 'words' },
  { ask: '하루에 얼마나 연습해야 해?', expects: 'either' },
];

/** 고칠 때 보지 않는 문장 */
export const UNSEEN_TALK_CASES: readonly TalkCase[] = [
  { ask: '안녕하세요!', expects: 'words' },
  { ask: '감사합니다 ㅎㅎ', expects: 'words' },
  { ask: '반가워', expects: 'words' },
  { ask: '잘 자', expects: 'words' },
  { ask: 'ㅋㅋㅋㅋ', expects: 'words' },
  { ask: '너 사람이야?', expects: 'words' },
  { ask: '오늘 하루 종일 과제만 했어', expects: 'either' },
  { ask: '요즘 의욕이 없어', expects: 'either' },
  { ask: '취업 준비가 너무 막막해', expects: 'either' },
  { ask: '나 뭐가 부족해 보여?', expects: 'next' },
  { ask: '오늘 뭐 하면 좋을까?', expects: 'next' },
  { ask: '네가 도와줄 수 있는 게 뭐야', expects: 'next' },
  { ask: '비전공자인데 할 수 있을까?', expects: 'either' },
  { ask: '포트폴리오는 어떻게 준비해?', expects: 'either' },
  { ask: '다음엔 뭘 하지', expects: 'next' },
];

/** 짧거나 돌려 말해 대화로 잘못 빠지기 쉬운 문제 찾기 */
export const INDIRECT_FIND_CASES: readonly EvaluationCase[] = [
  { ask: '코틀린으로 하는 과제', keywords: '코틀린', needs: ['Kotlin'] },
  { ask: '데브옵스 준비하고 있어', keywords: '데브옵스', needs: ['DevOps'] },
  {
    ask: '메시지 큐 써 보고 싶어',
    keywords: '메시지 큐',
    needs: ['메시지 큐'],
  },
  {
    ask: '타입스크립트로 만들 만한 거',
    keywords: '타입스크립트',
    needs: ['TypeScript'],
  },
  { ask: '결제 붙여 보고 싶은데', keywords: '결제', needs: ['결제'] },
  {
    ask: '디자이너 준비하는데 뭐 풀면 좋아?',
    keywords: '디자이너',
    needs: ['디자인'],
  },
  { ask: '블록체인 과제', keywords: '블록체인', needs: null },
  { ask: 'Go 언어로 할 거 있나', keywords: 'Go', needs: ['Go'] },
  { ask: '임베디드 개발자 준비 중이야', keywords: '임베디드', needs: null },
  {
    ask: '쿼리 수 줄이는 연습 하고 싶어',
    keywords: '쿼리',
    needs: ['쿼리 수'],
  },
];

/** 회사 준비를 묻는 말. 화면을 열지 않아야 한다. */
export interface CompanyCase {
  readonly ask: string;
  /** 보여 줘야 하는 공고의 회사. 목록에 없는 회사면 null이다. */
  readonly company: string | null;
  /** 함께 권해야 하는 문제 */
  readonly problem?: string;
}

export const COMPANY_CASES: readonly CompanyCase[] = [
  {
    ask: '무신사 들어가려면 뭐 해야해?',
    company: '무신사',
    problem: 'musinsa',
  },
  { ask: '무신사 가고 싶어', company: '무신사', problem: 'musinsa' },
  { ask: '무신사는 뭘 보고 뽑아?', company: '무신사', problem: 'musinsa' },
  { ask: '무신사 AI Test는 뭐야?', company: '무신사', problem: 'musinsa' },
  {
    ask: '업스테이지 전형이 어떻게 돼?',
    company: '업스테이지',
    problem: 'wishket-unicommerce',
  },
  { ask: '페이플 입사하고 싶은데 어떻게 준비해?', company: '페이플' },
  {
    ask: '토스 입사하려면 뭐 준비해야 돼?',
    company: null,
    problem: 'toss-scheduling',
  },
  { ask: '네이버 취업하려면?', company: null },
  { ask: '쿠팡 들어가고 싶은데 뭐부터 할까', company: null },
  { ask: '대기업 들어가려면 뭐 해야 해?', company: null },
  { ask: '좋은 회사 붙으려면 뭐가 필요해?', company: null },
];
