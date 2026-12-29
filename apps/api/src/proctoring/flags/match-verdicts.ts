import type { FlagVerdict, ProctoringFlag } from '@project-c/contracts';
import { createKeyPrefix, type UnjudgedFlag } from './find-flags.js';

/** ISO 8601에서 시작과 끝을 나누는 글자 */
const RANGE_SEPARATOR = '/';

export interface StoredVerdict {
  readonly flagKey: string;
  readonly verdict: FlagVerdict;
}

/**
 * 저장할 때 쓰는 이름. 판단할 때의 시작과 끝을 함께 적어, 나중에 장면의 시작이나 끝이 바뀌어도 겹치는지 알 수 있게 한다.
 * 예: recording-gap:camera:2026-12-26T09:00:00.000Z/2026-12-26T09:01:00.000Z
 */
export function createVerdictKey(flag: UnjudgedFlag): string {
  return `${flag.key}${RANGE_SEPARATOR}${flag.endedAt}`;
}

/**
 * 저장한 판단을 지금의 장면에 붙인다. 늦게 온 영상으로 장면이 길어지거나, 짧아지거나, 합쳐지거나, 나뉘어도 판단이 이어진다.
 * 합쳐진 장면의 판단이 서로 다르면 놓치지 않도록 “의심됨”을 남긴다.
 */
export function addVerdicts(
  flags: readonly UnjudgedFlag[],
  stored: readonly StoredVerdict[],
): ProctoringFlag[] {
  return flags.map((flag) => {
    const verdicts = findOwnVerdicts(flag, stored).map(
      ({ verdict }) => verdict,
    );
    return {
      ...flag,
      verdict: verdicts.includes('suspicious')
        ? 'suspicious'
        : (verdicts[0] ?? null),
    };
  });
}

/** 브라우저가 적은 시각을 그대로 쓰므로 늦게 온 영상으로 시작이 바뀌지 않는다. */
const FIXED_TYPES: readonly ProctoringFlag['type'][] = [
  'window-left',
  'monitor-added',
];

/**
 * 종류와 영상이 같고, 판단할 때의 구간이 지금의 장면과 겹치는 판단을 찾는다.
 * 시작이 바뀌지 않는 장면은 시작이 같은 것만 찾는다. 아직 돌아오지 않은 이탈이 다른 이탈과 겹칠 수 있다.
 */
export function findOwnVerdicts(
  flag: UnjudgedFlag,
  stored: readonly StoredVerdict[],
): StoredVerdict[] {
  const prefix = createKeyPrefix(flag);
  const startMs = Date.parse(flag.startedAt);
  const endMs = Date.parse(flag.endedAt);
  return stored.filter(({ flagKey }) => {
    if (!flagKey.startsWith(prefix)) {
      return false;
    }
    // 끝을 적지 않던 때의 이름에는 시작만 있다.
    const [judgedStart, judgedEnd = judgedStart] = flagKey
      .slice(prefix.length)
      .split(RANGE_SEPARATOR);
    const judgedStartMs = Date.parse(judgedStart);
    if (judgedStartMs === startMs) {
      return true;
    }
    return (
      // 되풀이한 장면은 서로 겹치지 않으므로 늦게 온 것으로 시작이 바뀌어도 이어 준다.
      (flag.repeats !== null || !FIXED_TYPES.includes(flag.type)) &&
      judgedStartMs < endMs &&
      startMs < Date.parse(judgedEnd)
    );
  });
}

/**
 * 장면 하나의 판단을 새로 고를 때 지울 것과 저장할 것. 판단 하나가 둘로 나뉜 장면에 붙어 있었으면,
 * 고르지 않은 장면의 판단은 그대로 남도록 그 장면의 이름으로 다시 적는다.
 */
export function replaceVerdict(
  flag: UnjudgedFlag,
  verdict: FlagVerdict,
  flags: readonly UnjudgedFlag[],
  stored: readonly StoredVerdict[],
): { removedKeys: string[]; saved: StoredVerdict[] } {
  const removed = findOwnVerdicts(flag, stored);
  const sharing = flags.filter(
    (other) =>
      other.key !== flag.key && findOwnVerdicts(other, removed).length > 0,
  );
  return {
    removedKeys: removed.map(({ flagKey }) => flagKey),
    saved: [
      { flagKey: createVerdictKey(flag), verdict },
      ...addVerdicts(sharing, stored).flatMap((other) =>
        other.verdict === null
          ? []
          : [{ flagKey: createVerdictKey(other), verdict: other.verdict }],
      ),
    ],
  };
}
