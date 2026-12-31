/** 같은 문제에서 브라우저 예시와 실제 작업 공간을 각각 제공한다. */
const STUDIOS = new Map([['musinsa', '/musinsa-flow/index.html#practice']]);

export function practiceStudio(problemId: string): string | undefined {
  return STUDIOS.get(problemId);
}

/** 홈과 도우미의 /solve 바로가기도 새 응시를 만들지 않는다. */
export function isFreePractice(
  query: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  return (
    query.attempt === undefined &&
    query.prepared !== '1' &&
    query.workspace !== '1'
  );
}

/** 실습 링크도 기존 응시와 문제 버전의 우선순위를 지킨다. */
export function workspaceHref(
  problemId: string,
  versionId?: string,
  attemptId?: string,
): string {
  const query = new URLSearchParams();
  query.set('workspace', '1');
  if (attemptId) query.set('attempt', attemptId);
  else if (versionId) query.set('version', versionId);
  return '/problems/' + problemId + '/solve' + (query.size ? '?' + query : '');
}

export function hasStudioPreview(detailHref: string): boolean {
  return [...STUDIOS.keys()].some((id) => detailHref === '/problems/' + id);
}

export function freePracticeHref(problemId: string): string {
  return '/problems/' + problemId + '/solve?preview=1';
}
