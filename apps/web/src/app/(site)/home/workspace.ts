import { z } from 'zod';
import { paneSchema, type Box, type Desktop, type Pane } from './home-schema';

const INSET = 16;
const savedPanes = z.array(paneSchema).max(5);

export function restorePanes(raw: string | null): Pane[] {
  try {
    const panes = savedPanes.parse(JSON.parse(raw ?? '[]'));
    return new Set(panes.map((p) => p.kind)).size === panes.length ? panes : [];
  } catch {
    return [];
  }
}

function limit(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)));
}
function fit(box: Box, desktop: Desktop): Box {
  const width = limit(box.width, 250, desktop.width);
  const height = limit(box.height, 260, desktop.height);
  return {
    x: limit(box.x, 0, desktop.width - width),
    y: limit(box.y, 0, desktop.height - height),
    width,
    height,
  };
}
function overlap(a: Box, b: Box) {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, width + 12) * Math.max(0, height + 12);
}

/** 새 창을 놓을 빈 곳. 열려 있던 창은 옮기지 않는다. */
function place(desktop: Desktop, others: Pane[], kind: Pane['kind']): Box {
  const halfWidth = (desktop.width - 48) / 2;
  const halfHeight = (desktop.height - 48) / 2;
  const isShort =
    kind === 'calendar' || kind === 'history' || kind === 'analysis';
  const { width, height } = fit(
    {
      x: 0,
      y: 0,
      width: Math.min(438, halfWidth < 300 ? desktop.width - 32 : halfWidth),
      height: isShort
        ? Math.min(410, Math.max(270, halfHeight))
        : Math.min(550, desktop.height - 32),
    },
    desktop,
  );
  const right = desktop.width - width;
  const bottom = desktop.height - height;
  const left = Math.min(INSET, right / 2);
  const top = Math.min(INSET, bottom / 2);
  const xs = kind === 'calendar' ? [right - left, left] : [left, right - left];
  const ys = [top, bottom - top];
  for (const { box } of others) {
    xs.push(box.x + box.width + INSET, box.x - width - INSET);
    ys.push(box.y + box.height + INSET, box.y - height - INSET);
  }
  let best = fit({ x: xs[0], y: ys[0], width, height }, desktop);
  let bestCost = Infinity;
  for (const y of ys)
    for (const x of xs) {
      const candidate = fit({ x, y, width, height }, desktop);
      const cost = others.reduce(
        (sum, pane) => sum + overlap(candidate, pane.box),
        0,
      );
      if (cost < bestCost) {
        bestCost = cost;
        best = candidate;
      }
    }
  return best;
}

/** 창을 열어 맨 앞에 둔다. 이미 열려 있으면 자리를 지키고 앞으로 가져온다. */
export function openPane(
  panes: Pane[],
  desktop: Desktop,
  kind: Pane['kind'],
  date?: string,
): Pane[] {
  const before = panes.find((p) => p.kind === kind);
  const others = panes.filter((p) => p.kind !== kind);
  return [
    ...others,
    {
      ...before,
      kind,
      box: before ? fit(before.box, desktop) : place(desktop, others, kind),
      date: date ?? before?.date,
    },
  ];
}
