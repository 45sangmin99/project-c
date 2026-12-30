export interface PracticeReview {
  readonly audience: '공용' | '디자이너용' | '개발자용';
  readonly basis:
    | '회원 출제'
    | '기업 공개 과제'
    | '참가 기록 복원'
    | 'Sphinx 자체 실습'
    | '출제사 해설'
    | '대회 공개 문제'
    | '공개 벤치마크';
}

/** 과거 CDN 목록이 남아 있어도 문제별로 검토한 항목만 연다. */
export const practiceReviews: ReadonlyMap<string, PracticeReview> = new Map([
  ['musinsa', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['toss-scheduling', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['sk-shuttle', { audience: '공용', basis: '참가 기록 복원' }],
  ['oliveyoung-wellness', { audience: '공용', basis: '참가 기록 복원' }],
  ['game-ops', { audience: '공용', basis: 'Sphinx 자체 실습' }],
  ['krafton-interview', { audience: '공용', basis: '참가 기록 복원' }],
  ['myrealtrip-booking', { audience: '공용', basis: '출제사 해설' }],
  ['supplios-workflow', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['gdpval-bazaar', { audience: '공용', basis: '공개 벤치마크' }],
  ['nasa-habitat', { audience: '디자이너용', basis: '대회 공개 문제' }],
  ['gdpval-turnover', { audience: '공용', basis: '공개 벤치마크' }],
  ['nasa-outdoors', { audience: '공용', basis: '대회 공개 문제' }],
  ['mirantus-pm', { audience: '공용', basis: '기업 공개 과제' }],
  ['tangible-support', { audience: '공용', basis: '기업 공개 과제' }],
  ['gdpval-presses', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-shipping', { audience: '공용', basis: '공개 벤치마크' }],
  ['heroku-scheduler', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['mcfox-ux', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['cityinnovate-pm', { audience: '공용', basis: '기업 공개 과제' }],
  ['feedme-dining', { audience: '공용', basis: '기업 공개 과제' }],
  ['tracksuit-retention', { audience: '공용', basis: '기업 공개 과제' }],
  ['tracksuit', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['iron-software', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['mimo', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['juntos', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['jtl-backend', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['jtl-frontend', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['jtl-devops', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['technology-advice', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['studio65', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['respaid', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['samilpwc-aurora', { audience: '공용', basis: '대회 공개 문제' }],
  ['kakao-video-check', { audience: '공용', basis: '대회 공개 문제' }],
  ['wishket-unicommerce', { audience: '공용', basis: '기업 공개 과제' }],
  ['opensurvey-list', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['babybilly-service', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['officeagent-documents', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['shopos-seven-states', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['creatorain-search', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['shopos-motion', { audience: '디자이너용', basis: '기업 공개 과제' }],
  [
    'shopos-figma-production',
    { audience: '디자이너용', basis: '기업 공개 과제' },
  ],
  ['shopos-design-ops', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['shopos-workflow', { audience: '디자이너용', basis: '기업 공개 과제' }],
  ['gdpval-grand-rounds', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-maintenance', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-orchestra', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-receiving', { audience: '공용', basis: '공개 벤치마크' }],
  ['kakao-atlantis', { audience: '공용', basis: '대회 공개 문제' }],
  ['kakao-battles', { audience: '공용', basis: '대회 공개 문제' }],
  ['kakao-handover', { audience: '공용', basis: '대회 공개 문제' }],
  ['kakao-menu', { audience: '공용', basis: '대회 공개 문제' }],
  ['gdpval-chat-feedback', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-freight-quote', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-move-out', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-return-policy', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-vehicle-damage', { audience: '공용', basis: '공개 벤치마크' }],
  ['future-evals', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['gofig-inbox', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['rayy-partner', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['seed-survey', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['artinus-ocr', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['postmath-meetup', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['officeagent-migration', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['supalead-tracking', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-disclosures', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-funding', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-location', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-media', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-media-pricing', { audience: '공용', basis: '기업 공개 과제' }],
  ['aiat-parliament', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['aiat-suppliers', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['gdpval-candy-stores', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-cleanup-rotation', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-display-order', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-warehouse-incidents', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-welding-capacity', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-workload', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-bridge-report', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-headlamp-npv', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-headlamp-switch', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-resort-buy', { audience: '공용', basis: '공개 벤치마크' }],
  ['gdpval-uat', { audience: '공용', basis: '공개 벤치마크' }],
  ['betterup-june', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['betterup-plants', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['kakao-textfinder', { audience: '공용', basis: '대회 공개 문제' }],
  ['allra-basket', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['jaseci-claims', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['omni-inspector', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['onecredit-summary', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['shopos-activation', { audience: '공용', basis: '기업 공개 과제' }],
  ['shopos-attribution', { audience: '공용', basis: '기업 공개 과제' }],
  ['teamtheory-fund', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['matic-postfeed', { audience: '개발자용', basis: '기업 공개 과제' }],
  ['unifa-nurserylog', { audience: '개발자용', basis: '기업 공개 과제' }],
]);

export const TOSS_CHALLENGE = 'https://toss.im/career/designer-challenge-2026';

/** 과거 풀이와 리포트는 ID로 계속 열되, 새 문제 선택에는 기업 원문만 노출한다. */
export function isListedPractice(
  review: PracticeReview,
  manifest: {
    readonly originalMarkdown?: boolean;
    readonly sourceUrl: string | null;
  },
): boolean {
  return (
    review.basis === '기업 공개 과제' &&
    (manifest.originalMarkdown === true ||
      manifest.sourceUrl === TOSS_CHALLENGE)
  );
}

export interface SearchablePractice {
  readonly id: string;
  readonly title: string;
  readonly client: string;
  readonly job: string;
  readonly request: string;
  readonly audience: string;
  readonly basis: string;
}

/** 문제 목록의 검색. 입력한 단어가 모두 들어 있어야 한다. */
export function matchesPractice(
  query: string,
  practice: SearchablePractice,
  keywords: readonly string[],
): boolean {
  const { id, title, client, job, request, audience, basis } = practice;
  const terms = [id, title, client, job, request, audience, basis, ...keywords]
    .join(' ')
    .toLowerCase()
    .replace(/\s/g, '');
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => terms.includes(word));
}
