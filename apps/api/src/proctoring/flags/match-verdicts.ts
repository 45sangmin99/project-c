import type { FlagVerdict, ProctoringFlag } from '@project-c/contracts';
import { createKeyPrefix, type UnjudgedFlag } from './find-flags.js';

export interface StoredVerdict {
  readonly flagKey: string;
  readonly verdict: FlagVerdict;
}

/**
 * 저장한 판단을 지금의 장면에 붙인다. 늦게 온 영상으로 장면이 앞으로 길어지거나 합쳐져도 판단이 이어진다.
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
 * 종류가 같고, 판단할 때의 시작 시각이 지금의 장면 안에 있는 판단을 찾는다.
 * 시작이 바뀌지 않는 장면은 이름이 같은 것만 찾는다. 아직 돌아오지 않은 이탈이 다른 이탈과 겹칠 수 있다.
 */
export function findOwnVerdicts(
  flag: UnjudgedFlag,
  stored: readonly StoredVerdict[],
): StoredVerdict[] {
  if (FIXED_TYPES.includes(flag.type)) {
    return stored.filter(({ flagKey }) => flagKey === flag.key);
  }
  const prefix = createKeyPrefix(flag);
  const startMs = Date.parse(flag.startedAt);
  const endMs = Date.parse(flag.endedAt);
  return stored.filter(({ flagKey }) => {
    if (!flagKey.startsWith(prefix)) {
      return false;
    }
    const judgedMs = Date.parse(flagKey.slice(prefix.length));
    return judgedMs === startMs || (startMs < judgedMs && judgedMs < endMs);
  });
}
