// 고친 줄 수를 센다. 화면에는 숫자만 먼저 보내고, 내용은 응시자가 펼칠 때 보낸다.
const linesOf = (text) => (text ? text.replace(/\n$/, '').split('\n') : []);
const maxCells = 4_000_000;

/** 두 글에서 더한 줄과 뺀 줄의 수. 너무 길면 겹치지 않는 가운데를 모두 바뀐 것으로 센다. */
export function countLines(before, after) {
  const a = linesOf(before), b = linesOf(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const left = a.slice(start, a.length - end), right = b.slice(start, b.length - end);
  if (!left.length || !right.length || left.length * right.length > maxCells)
    return { added: right.length, removed: left.length };
  let row = new Uint32Array(right.length + 1);
  for (const line of left) {
    const next = new Uint32Array(right.length + 1);
    for (let j = 0; j < right.length; j++) next[j + 1] = line === right[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]);
    row = next;
  }
  const same = row[right.length];
  return { added: right.length - same, removed: left.length - same };
}
