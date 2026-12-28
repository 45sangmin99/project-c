const SOURCE_PATHS = [
  'https://github.com/',
  'https://toss.im/career/',
  'https://talent.skhynix.com/hub/ko/company/story/',
  'https://5giran.com/writing/cofaton-2026/',
  'https://brunch.co.kr/@luma/5',
  'https://brunch.co.kr/@andkakao/324',
  'https://brunch.co.kr/@andkakao/321',
  'https://brunch.co.kr/@andkakao/322',
  'https://brunch.co.kr/@andkakao/323',
  'https://brunch.co.kr/@andkakao/325',
  'https://brunch.co.kr/@andkakao/327',
  'https://axacademy.ai/axwar/samilpwc-1',
  'https://blog.myrealtrip.com/',
  'https://www.spaceappschallenge.org/2025/challenges/',
  'https://huggingface.co/datasets/openai/gdpval/viewer/default/train?row=',
];

const REFERENCE_PATHS = [
  'https://apply-for-innovation-funding.service.gov.uk/competition/2141/overview/0b4e5073-a63c-44ff-b4a7-84db8a92ff9f#summary',
  'https://www.tidio.com/blog/best-practices-for-live-chat-etiquette/',
  'https://www.kaggle.com/',
  'https://www.gov.br/receitafederal/',
  'https://cofathon.getcofa.com/',
  'https://www.etnews.com/20260813000385',
  'https://www.jbaehova.com/detail/cofathon-2026',
  'https://kr.linkedin.com/posts/jaya1997_',
  'https://www.youtube.com/watch?v=',
  'https://corp.oliveyoung.com/ko/newsroom/',
  'https://www.myrealtrip.com/',
  'https://jocodingax.ai/blog/',
  'https://power.larc.nasa.gov/',
  'https://huggingface.co/datasets/openai/gdpval/resolve/',
];

export function isPracticeSource(url: string): boolean {
  return SOURCE_PATHS.some((prefix) => url.startsWith(prefix));
}

export function isGitHubSource(url: string): boolean {
  return url.startsWith('https://github.com/');
}

export function getSourceLabel(url: string): string {
  if (isGitHubSource(url)) return 'GitHub 원문';
  if (url.startsWith('https://brunch.co.kr/@andkakao/')) return '대회 원문';
  switch (new URL(url).hostname) {
    case 'talent.skhynix.com':
      return '대회 안내';
    case 'brunch.co.kr':
    case '5giran.com':
      return '참가 후기';
    case 'blog.myrealtrip.com':
      return '출제사 해설';
    case 'axacademy.ai':
    case 'www.spaceappschallenge.org':
      return '대회 원문';
    case 'huggingface.co':
      return '벤치마크 원문';
    default:
      return '기업 원문';
  }
}

/** 채용 공고와 핸드북의 특정 절은 프로젝트 ZIP을 제공하지 않는다. */
export function getArchiveUrl(url: string | null): string | null {
  const match = url?.match(
    /^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/([a-f0-9]{40})\/[^?#]+$/,
  );
  return match
    ? `https://github.com/${match[1]}/archive/${match[2]}.zip`
    : null;
}

/** 지문에서 한 항목 전체가 공개 자료의 마크다운 링크인 경우만 처리한다. */
export function parsePracticeLink(
  text: string,
): { label: string; url: string } | null {
  const match = text.match(
    /^\[([^\]]+)\]\((https:\/\/[^\s)]+|\/problems\/[a-z][a-z0-9-]*\/inputs\.json)\)$/,
  );
  if (!match) return null;
  const [, label, url] = match;
  if (
    url.startsWith('/problems/') ||
    isPracticeSource(url) ||
    REFERENCE_PATHS.some((prefix) => url.startsWith(prefix))
  ) {
    return { label, url };
  }
  return null;
}
