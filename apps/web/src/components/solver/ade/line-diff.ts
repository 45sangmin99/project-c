export interface DiffLine {
  readonly kind: 'same' | 'added' | 'removed';
  readonly text: string;
  /** 앞 내용에서의 줄 번호 */
  readonly before?: number;
  /** 지금 내용에서의 줄 번호 */
  readonly after?: number;
}
export interface Hunk {
  readonly start: number;
  readonly lines: readonly DiffLine[];
}

const CONTEXT = 3;
/** 이보다 크면 가운데를 통째로 바뀐 것으로 보여 화면이 멈추지 않게 한다. */
const MAX_CELLS = 4_000_000;

export function splitLines(text: string): readonly string[] {
  return text ? text.replace(/\n$/, '').split('\n') : [];
}

/** 두 글을 줄마다 견준다. 뺀 줄을 더한 줄보다 먼저 놓는다. */
export function compareLines(
  before: readonly string[],
  after: readonly string[],
): readonly DiffLine[] {
  let start = 0;
  while (
    start < before.length &&
    start < after.length &&
    before[start] === after[start]
  ) {
    start++;
  }
  let end = 0;
  while (
    end < before.length - start &&
    end < after.length - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  const lines: DiffLine[] = [];
  const same = (a: number, b: number) =>
    lines.push({ kind: 'same', text: before[a], before: a + 1, after: b + 1 });
  const remove = (a: number) =>
    lines.push({ kind: 'removed', text: before[a], before: a + 1 });
  const add = (b: number) =>
    lines.push({ kind: 'added', text: after[b], after: b + 1 });
  for (let i = 0; i < start; i++) {
    same(i, i);
  }
  const rows = before.length - start - end;
  const columns = after.length - start - end;
  let a = 0;
  let b = 0;
  if (rows * columns <= MAX_CELLS) {
    const width = columns + 1;
    const common = new Uint32Array((rows + 1) * width);
    for (let i = rows - 1; i >= 0; i--) {
      for (let j = columns - 1; j >= 0; j--) {
        common[i * width + j] =
          before[start + i] === after[start + j]
            ? common[(i + 1) * width + j + 1] + 1
            : Math.max(common[(i + 1) * width + j], common[i * width + j + 1]);
      }
    }
    while (a < rows && b < columns) {
      if (before[start + a] === after[start + b]) {
        same(start + a++, start + b++);
      } else if (common[(a + 1) * width + b] >= common[a * width + b + 1]) {
        remove(start + a++);
      } else {
        add(start + b++);
      }
    }
  }
  while (a < rows) {
    remove(start + a++);
  }
  while (b < columns) {
    add(start + b++);
  }
  for (let i = 0; i < end; i++) {
    same(before.length - end + i, after.length - end + i);
  }
  return lines;
}

/** 바뀐 곳과 그 앞뒤 세 줄만 남긴다. */
export function createHunks(lines: readonly DiffLine[]): readonly Hunk[] {
  const isNear = new Uint8Array(lines.length);
  lines.forEach((line, index) => {
    if (line.kind !== 'same') {
      isNear.fill(1, Math.max(0, index - CONTEXT), index + CONTEXT + 1);
    }
  });
  const hunks: { start: number; lines: DiffLine[] }[] = [];
  lines.forEach((line, index) => {
    if (!isNear[index]) {
      return;
    }
    if (!isNear[index - 1]) {
      hunks.push({ start: line.before ?? line.after ?? 1, lines: [] });
    }
    hunks.at(-1)?.lines.push(line);
  });
  return hunks;
}

export function countChanges(lines: readonly DiffLine[]): {
  readonly added: number;
  readonly removed: number;
} {
  return {
    added: lines.filter((line) => line.kind === 'added').length,
    removed: lines.filter((line) => line.kind === 'removed').length,
  };
}
