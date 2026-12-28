const lastSavedKey = (owner: string | null, id: string) =>
  'project-c:last-practice:' + (owner ?? 'guest') + ':' + id;

export function lastPractice(owner: string | null, id: string) {
  try {
    const latest = Number(localStorage.getItem(lastSavedKey(owner, id)));
    if (Number.isSafeInteger(latest) && latest > 0) return latest;
    // 이전 홈에서 저장한 날짜별 기록도 이어서 풀기 정렬에 사용한다.
    const raw = localStorage.getItem(
      'project-c:activity:' + (owner ?? 'guest') + ':' + id,
    );
    return raw
      ? Math.max(
          0,
          ...Object.values(JSON.parse(raw)).filter(
            (v): v is number =>
              typeof v === 'number' && Number.isSafeInteger(v),
          ),
        )
      : 0;
  } catch {
    return 0;
  }
}

export function notePractice(owner: string | null, key: string) {
  const match =
    /^project-c:(?:solver:practice|submission):([a-zA-Z0-9_-]+)$/.exec(key);
  if (!match) return;
  try {
    localStorage.setItem(lastSavedKey(owner, match[1]), String(Date.now()));
  } catch {
    /* 최근 순서 저장이 차단돼도 풀이 저장 결과는 유지한다. */
  }
}
