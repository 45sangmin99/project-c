import {
  type ProctoringFlag,
  proctoringFlagTypeSchema,
  type UnjudgedScenes,
} from '@project-c/contracts';

/** 판단하지 않은 장면을 종류마다 하나로 묶는다. 되풀이한 장면은 하나씩 풀어서 센다. 장면이 많아도 현황판에 보내는 크기가 늘지 않는다. */
export function summarizeUnjudged(
  flags: readonly ProctoringFlag[],
): UnjudgedScenes[] {
  return proctoringFlagTypeSchema.options.flatMap((type) => {
    // 길이가 같으면 먼저 생긴 장면이 앞에 남아, 장면이 늘어도 카드의 그림이 바뀌지 않는다.
    const scenes = flags.filter(
      (flag) => flag.type === type && flag.verdict === null,
    );
    const [longest, ...others] = scenes
      .flatMap((flag) =>
        (flag.repeats ?? [flag]).map(({ startedAt, endedAt }) => ({
          key: flag.key,
          startedAt,
          endedAt,
        })),
      )
      .toSorted((a, b) => getLength(b) - getLength(a));
    return longest
      ? {
          type,
          count: others.length + 1,
          sceneCount: scenes.length,
          totalMs: [longest, ...others].reduce(
            (total, scene) => total + getLength(scene),
            0,
          ),
          longest,
        }
      : [];
  });
}

function getLength({ startedAt, endedAt }: UnjudgedScenes['longest']): number {
  return Date.parse(endedAt) - Date.parse(startedAt);
}
