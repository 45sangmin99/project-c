import type { Commit } from './git-state';

export interface GraphLine {
  readonly lane: number;
  /** 이 줄기가 위에서 어디로 이어지는지 */
  readonly path: 'through' | 'end' | 'join';
}
export interface GraphRow {
  readonly commit: Commit;
  readonly lane: number;
  /** 위에서 내려오는 줄기 */
  readonly above: readonly GraphLine[];
  readonly hasParent: boolean;
  /** 합친 커밋에서 다른 부모로 갈라지는 줄기 */
  readonly merged: readonly number[];
  /** 아래로 이어지는 줄기 */
  readonly below: readonly number[];
}

interface Lane {
  readonly id: string;
  /** main의 자리를 잡아 두기만 했고 아직 만나지 않았으면 선을 긋지 않는다. */
  readonly isLive: boolean;
}

/**
 * 새것부터 놓인 커밋에 줄기를 정한다. main은 늘 맨 왼쪽이다.
 * 줄기에는 다음에 만날 커밋을 적어 두고, 갈라진 곳에서 하나로 모은다.
 */
export function layGraph(
  commits: readonly Commit[],
  mainTip: string | undefined,
): readonly GraphRow[] {
  const lanes: (Lane | null)[] = [
    mainTip ? { id: mainTip, isLive: false } : null,
  ];
  const findFree = () => {
    const at = lanes.findIndex((lane, index) => index > 0 && !lane);
    return at < 0 ? lanes.length : at;
  };
  return commits.map((commit) => {
    const found = lanes.findIndex((lane) => lane?.id === commit.id);
    const lane = found < 0 ? findFree() : found;
    const above = lanes.flatMap((item, index): GraphLine[] =>
      !item?.isLive
        ? []
        : [
            {
              lane: index,
              path:
                item.id !== commit.id
                  ? 'through'
                  : index === lane
                    ? 'end'
                    : 'join',
            },
          ],
    );
    lanes.forEach((item, index) => {
      if (item?.id === commit.id) {
        lanes[index] = null;
      }
    });
    const [first, ...others] = commit.parents;
    lanes[lane] = first ? { id: first, isLive: true } : null;
    const merged = others.map((id) => {
      const known = lanes.findIndex(
        (item, index) => index !== lane && item?.id === id,
      );
      const at = known < 0 ? findFree() : known;
      lanes[at] = { id, isLive: true };
      return at;
    });
    return {
      commit,
      lane,
      above,
      hasParent: first !== undefined,
      merged,
      below: lanes.flatMap((item, index) => (item?.isLive ? [index] : [])),
    };
  });
}

export function countLanes(rows: readonly GraphRow[]): number {
  return Math.max(
    1,
    ...rows.flatMap((row) => [
      row.lane + 1,
      ...row.above.map((line) => line.lane + 1),
      ...row.below.map((lane) => lane + 1),
    ]),
  );
}

/** 이 커밋에서 부모를 따라 닿는 모든 커밋 */
export function findAncestors(
  commits: readonly Commit[],
  tip: string | undefined,
): ReadonlySet<string> {
  const byId = new Map(commits.map((commit) => [commit.id, commit]));
  const reached = new Set<string>();
  const waiting = tip ? [tip] : [];
  while (waiting.length) {
    const id = waiting.pop();
    if (id && !reached.has(id)) {
      reached.add(id);
      waiting.push(...(byId.get(id)?.parents ?? []));
    }
  }
  return reached;
}
