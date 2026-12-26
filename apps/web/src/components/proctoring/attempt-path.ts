import type { ActiveSession } from './proctoring-session';

/**
 * 화면을 옮겼을 때 감독을 어떻게 할지 정한다.
 * - keep: 그대로 둔다
 * - finish: 녹화를 끝낸다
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
