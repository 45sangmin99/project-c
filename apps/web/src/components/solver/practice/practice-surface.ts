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
    query.trial === undefined &&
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
  return '/problems/' + problemId + '/solve?' + query;
}

export function hasStudioPreview(detailHref: string): boolean {
  return [...STUDIOS.keys()].some((id) => detailHref === '/problems/' + id);
}

export function freePracticeHref(problemId: string): string {
  return '/problems/' + problemId + '/solve?preview=1';
}

/** 새 가상환경 연습만 안내로 보낸다. 예시·준비 완료·기존 응시 링크는 그대로 연다. */
export function isNewWorkspacePractice(
  query: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  return (
    query.workspace === '1' &&
    query.trial === undefined &&
    query.attempt === undefined &&
    query.prepared !== '1' &&
    query.preview === undefined
  );
}

/** 장치 연결 여부와 무관하게 과제 안내 중에 같은 공개판의 환경을 준비한다. */
export function preparationHref(
  problemId: string,
  versionId?: string,
  attemptId?: string,
  proctoring: 'on' | 'off' = 'on',
): string {
  const query = new URLSearchParams();
  if (attemptId) query.set('attempt', attemptId);
  else if (versionId) query.set('version', versionId);
  query.set('proctoring', proctoring);
  return '/problems/' + problemId + '/prepare?' + query;
}

/** 할당된 응시가 있으면 새로 등록하지 않고 해당 작업 공간을 연다. */
export function preparedSolveHref(
  solveHref: string,
  attemptId?: string,
): string {
  if (!attemptId) return solveHref;
  const [path, search] = solveHref.split('?');
  const params = new URLSearchParams(search);
  if (params.has('attempt')) return solveHref;
  params.delete('version');
  params.set('attempt', attemptId);
  return path + '?' + params;
}
