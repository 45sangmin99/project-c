/** 기존 시연 링크를 직접 열었을 때만 예시 작업실을 보여 준다. */
export function practiceStudio(problemId: string): string | undefined {
  return problemId === 'musinsa'
    ? '/musinsa-flow/index.html#practice'
    : undefined;
}

export function isNewPractice(
  query: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  return (
    query.attempt === undefined &&
    query.prepared !== '1' &&
    query.preview === undefined
  );
}

export function freePracticeHref(
  problemId: string,
  versionId?: string,
  attemptId?: string,
): string {
  const url = '/problems/' + problemId + '/solve';
  if (attemptId) return url + '?attempt=' + encodeURIComponent(attemptId);
  return versionId ? url + '?version=' + encodeURIComponent(versionId) : url;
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
