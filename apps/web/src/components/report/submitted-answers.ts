// 채점 API가 없는 데모에서는 현재 탭에만 문제별로 마지막 답변을 보관한다.
function storageKey(problemId: string) {
  return `practice-answers:${problemId}`;
}

export function saveAnswers(
  problemId: string,
  answers: readonly string[],
): void {
  try {
    const key = storageKey(problemId);
    // 용량 부족으로 저장이 실패해도 이전 제출물을 새 답변으로 보여 주지 않는다.
    sessionStorage.removeItem(key);
    sessionStorage.setItem(key, JSON.stringify(answers));
  } catch {
    // 브라우저 저장소가 꺼져 있어도 리포트로 이동한다.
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
