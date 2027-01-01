import type { ActiveSession, PreparedSession } from './proctoring-session';

/**
 * 화면을 옮겼을 때 감독을 어떻게 할지 정한다.
 * - keep: 그대로 둔다
 * - finish: 시험의 녹화나 연습에서 지켜보는 것을 끝낸다
 * - release: 준비하며 켠 카메라와 화면 공유를 끈다
 */
export function decideOnPath(
  pathname: string,
  active: Pick<ActiveSession, 'mode' | 'problemId'> | null,
): 'keep' | 'finish' | 'release' {
  if (!active) {
    return pathname.endsWith('/prepare') ? 'keep' : 'release';
  }
  const problemPath = `/problems/${active.problemId}`;
  if (active.mode === 'exam') {
    // 시험 중에 다른 화면으로 나가도 제한 시간이 흐르므로 녹화를 이어 간다.
    return pathname === `${problemPath}/result` ? 'finish' : 'keep';
  }
  const attemptPaths = ['prepare', 'solve', 'questions'].map(
    (page) => `${problemPath}/${page}`,
  );
  return attemptPaths.includes(pathname) ? 'keep' : 'finish';
}

/** 휴대폰의 상태를 볼 감독. 다른 시험을 끝내지 않고 준비하고 있으면 새로 연결할 휴대폰을 본다. */
export function pickWatchedId(
  pathname: string,
  prepared: Pick<PreparedSession, 'id'> | null,
  active: Pick<ActiveSession, 'id' | 'hasPhone'> | null,
): string | undefined {
  const connected = active?.hasPhone ? active : null;
  const watched = pathname.endsWith('/prepare')
    ? (prepared ?? connected)
    : (connected ?? prepared);
  return watched?.id;
}
