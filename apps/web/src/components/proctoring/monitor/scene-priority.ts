import type { ProctoringFlagType, UnjudgedScenes } from '@project-c/contracts';
import { formatLength, SCENE_NAMES } from '../flags/scene-text';

/**
 * 담당자가 볼 순서. 부정행위일 가능성을 점수로 매긴 것이 아니다.
 * - first: 대리 응시, 옆 사람의 도움, 작업 공간 밖의 도구처럼 감독으로 찾으려는 것
 * - reference: 평범하게 풀어도 자주 생기는 것
 * - connection: 녹화가 잠깐 끊긴 것
 */
export type ScenePriority = 'first' | 'reference' | 'connection';

/** 아래 세 값은 처음 값이다. 담당자의 판단으로 잰 오탐률을 보고 고친다. */
const MANY_WINDOW_LEFT = 3;
const LONG_WINDOW_LEFT_MS = 30_000;
const LONG_GAP_MS = 60_000;

/** 같은 순서 안에서는 여기에 먼저 적은 종류가 앞에 온다. */
const TYPE_ORDER: readonly ProctoringFlagType[] = [
  'different-face',
  'multiple-faces',
  'monitor-added',
  'window-left',
  'no-face',
  'head-turned',
  'recording-gap',
];
const PRIORITY_ORDER: readonly ScenePriority[] = [
  'first',
  'reference',
  'connection',
];

export function getPriority({
  type,
  count,
  totalMs,
  longest,
}: UnjudgedScenes): ScenePriority {
  switch (type) {
    case 'different-face':
    case 'multiple-faces':
    case 'monitor-added':
      return 'first';
    case 'window-left':
      return count >= MANY_WINDOW_LEFT || totalMs >= LONG_WINDOW_LEFT_MS
        ? 'first'
        : 'reference';
    case 'no-face':
    case 'head-turned':
      return 'reference';
    case 'recording-gap':
      // 카메라를 일부러 꺼 둔 것일 수도 있어 길게 끊긴 것은 따로 본다.
      return Date.parse(longest.endedAt) - Date.parse(longest.startedAt) >=
        LONG_GAP_MS
        ? 'reference'
        : 'connection';
    default:
      throw new Error(`처리하지 않은 장면: ${type satisfies never}`);
  }
}

/** 먼저 볼 것이 앞에 온다. */
export function sortScenes(
  scenes: readonly UnjudgedScenes[],
): UnjudgedScenes[] {
  return scenes.toSorted((a, b) => getSceneRank(a) - getSceneRank(b));
}

/** 작을수록 먼저 본다. */
export function getSceneRank(scenes: UnjudgedScenes): number {
  return (
    PRIORITY_ORDER.indexOf(getPriority(scenes)) * TYPE_ORDER.length +
    TYPE_ORDER.indexOf(scenes.type)
  );
}

/** 예: 창 이탈 4번, 모두 3분 10초. 모니터 추가는 길이에 뜻이 없어 적지 않는다. */
export function describeScenes({
  type,
  count,
  totalMs,
}: UnjudgedScenes): string {
  const name = `${SCENE_NAMES[type]} ${count}번`;
  if (type === 'monitor-added') {
    return name;
  }
  return `${name}, ${count > 1 ? '모두 ' : ''}${formatLength(totalMs)}`;
}
