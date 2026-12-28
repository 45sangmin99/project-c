import type { PlaybackScene } from '../playback';

/** 방금 판단한 장면의 다음부터 찾고, 끝까지 없으면 처음부터 찾는다. 모두 판단했으면 undefined다. */
export function findNextUnjudged(
  scenes: readonly PlaybackScene[],
  judgedKey: string,
  isJudged: (scene: PlaybackScene) => boolean,
): PlaybackScene | undefined {
  const index = scenes.findIndex(({ key }) => key === judgedKey);
  return [...scenes.slice(index + 1), ...scenes.slice(0, index)].find(
    (scene) => scene.key !== judgedKey && !isJudged(scene),
  );
}
