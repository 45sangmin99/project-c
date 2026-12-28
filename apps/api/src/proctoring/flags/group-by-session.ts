/** 여러 감독의 행을 한 번에 읽은 뒤 감독마다 나눈다. 행의 순서는 그대로다. */
export function groupBySession<T extends { readonly sessionId: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.sessionId);
    if (group) {
      group.push(row);
    } else {
      groups.set(row.sessionId, [row]);
    }
  }
  return groups;
}
