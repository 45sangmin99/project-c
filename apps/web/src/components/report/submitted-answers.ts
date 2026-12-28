// 채점 API가 없는 데모에서는 현재 탭에만 문제별로 마지막 답변을 보관한다.
function storageKey(problemId: string): string {
  return `practice-answers:${problemId}`;
}

export function saveAnswers(
  problemId: string,
  answers: readonly string[],
): boolean {
  try {
    sessionStorage.setItem(storageKey(problemId), JSON.stringify(answers));
    return true;
  } catch {
    return false;
  }
}

export function readAnswers(problemId: string): readonly string[] | null {
  try {
    const raw = sessionStorage.getItem(storageKey(problemId));
    const value: unknown = raw && JSON.parse(raw);
    return Array.isArray(value) &&
      value.every((entry) => typeof entry === 'string')
      ? value
      : null;
  } catch {
    return null;
  }
}
