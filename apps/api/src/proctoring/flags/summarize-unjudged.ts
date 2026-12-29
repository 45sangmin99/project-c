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
    const lengths = flags
      .filter((flag) => flag.type === type && flag.verdict === null)
      .map(
        ({ startedAt, endedAt }) => Date.parse(endedAt) - Date.parse(startedAt),
      );
    return lengths.length === 0
      ? []
      : {
          type,
          count: lengths.length,
          totalMs: lengths.reduce((total, length) => total + length, 0),
          longestMs: Math.max(...lengths),
        };
  });
}
