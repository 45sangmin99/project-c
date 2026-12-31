/** 자유 연습만 임시 분리한다. 항목을 빼면 원래의 버전 선택과 이어 풀기로 돌아간다. */
const STUDIOS = new Map([['musinsa', '/musinsa-flow/index.html#practice']]);

export function practiceStudio(problemId: string): string | undefined {
  return STUDIOS.get(problemId);
}

/** 홈과 도우미의 /solve 바로가기도 새 응시를 만들지 않는다. */
export function isFreePractice(
  query: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  return query.attempt === undefined && query.prepared !== '1';
}

export function hasStudioPreview(detailHref: string): boolean {
  return [...STUDIOS.keys()].some((id) => detailHref === '/problems/' + id);
}

export function freePracticeHref(
  problemId: string,
  versionId?: string,
  attemptId?: string,
): string {
  const url = '/problems/' + problemId + '/solve';
  if (practiceStudio(problemId)) {
    return url + '?preview=1';
  }
  if (attemptId) {
    return url + '?attempt=' + attemptId;
  }
  return versionId ? url + '?version=' + versionId : url;
}
