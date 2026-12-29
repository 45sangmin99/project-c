import {
  type ProctoringFlag,
  proctoringFlagTypeSchema,
  type UnjudgedScenes,
} from '@project-c/contracts';

/** 판단하지 않은 장면을 종류마다 하나로 묶는다. 장면이 많아도 현황판에 보내는 크기가 늘지 않는다. */
export function summarizeUnjudged(
  flags: readonly ProctoringFlag[],
): UnjudgedScenes[] {
  return proctoringFlagTypeSchema.options.flatMap((type) => {
    // 길이가 같으면 먼저 생긴 장면이 앞에 남아, 장면이 늘어도 카드의 그림이 바뀌지 않는다.
    const [longest, ...others] = flags
      .filter((flag) => flag.type === type && flag.verdict === null)
      .toSorted((a, b) => getLength(b) - getLength(a));
    return longest
      ? {
          type,
          count: others.length + 1,
          totalMs: [longest, ...others].reduce(
            (total, flag) => total + getLength(flag),
            0,
          ),
          longest: {
            key: longest.key,
            startedAt: longest.startedAt,
            endedAt: longest.endedAt,
          },
        }
      : [];
  });
}

function getLength({ startedAt, endedAt }: ProctoringFlag): number {
  return Date.parse(endedAt) - Date.parse(startedAt);
}
