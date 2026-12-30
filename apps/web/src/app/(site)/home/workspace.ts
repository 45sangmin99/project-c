import { z } from 'zod';
import {
  windowInfoSchema,
  windowTitles,
  type Box,
  type Desktop,
  type WindowChange,
  type WindowInfo,
} from './home-schema';
import type { Running } from './home-surface';

export type Pane = WindowInfo & { running?: Running };
const savedWindows = z.array(windowInfoSchema).max(5);
export function restoreWindows(raw: string | null): Pane[] | undefined {
  if (!raw) return;
  try {
    const items = savedWindows.parse(JSON.parse(raw));
    if (
      new Set(items.map((w) => w.kind)).size !== items.length ||
      items.some((w) => w.kind === 'custom')
    )
      return;
    return items.map((w) => ({ ...w, title: windowTitles[w.kind] }));
  } catch {
    return;
  }
}
export function saveWindows(panes: Pane[]): string {
  return JSON.stringify(
    panes
      .filter((p) => p.kind !== 'custom')
      .map(({ kind, title, box, date, query, role }) => ({
        kind,
        title,
        box,
        date,
        query,
        role,
      })),
  );
}

function limit(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)));
}
export function fit(box: Box, desktop: Desktop): Box {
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

function place(
  d: Desktop,
  others: Pane[],
  base: Box,
  change: WindowChange,
  existing?: Box,
): Box {
  const inset = 16;
  const { size, position } = change;
  const scale = size === 'larger' ? 1.25 : size === 'smaller' ? 0.8 : 1;
  const sizes = {
    small: { width: 304, height: 324 },
    medium: { width: 412, height: 405 },
    large: { width: d.width * 0.75, height: d.height * 0.8 },
    half: { width: d.width / 2, height: d.height },
    full: d,
    larger: { width: base.width * scale, height: base.height * scale },
    smaller: { width: base.width * scale, height: base.height * scale },
  };
  const preset = size ? sizes[size] : base;
  const { width, height } = fit(
    {
      ...base,
      width: change.width ?? preset.width,
      height: change.height ?? preset.height,
    },
    d,
  );
  const right = d.width - width;
  const bottom = d.height - height;
  const margin = size === 'half' || size === 'full' ? 0 : inset;
  const x0 = Math.min(margin, right / 2),
    y0 = Math.min(margin, bottom / 2);
  const left = x0,
    top = y0;
  let x = base.x,
    y = base.y;
  if (position) {
    x = position.includes('left')
      ? left
      : position.includes('right')
        ? right - x0
        : right / 2;
    y = position.includes('top')
      ? top
      : position.includes('bottom')
        ? bottom - y0
        : bottom / 2;
  } else if (existing) {
    if (existing.x + existing.width === d.width - inset) x = right - x0;
    if (existing.y + existing.height === d.height - inset) y = bottom - y0;
  } else {
    // 새 창만 빈 곳을 찾는다. 열려 있던 창은 자동 재배치하지 않는다.
    const xs =
      change.target === 'calendar' ? [right - x0, left] : [left, right - x0];
    const ys = [top, bottom - y0];
    for (const { box } of others) {
      xs.push(box.x + box.width + inset, box.x - width - inset);
      ys.push(box.y + box.height + inset, box.y - height - inset);
    }
    let best = Infinity;
    for (const cy of ys)
      for (const cx of xs) {
        const candidate = fit({ x: cx, y: cy, width, height }, d);
        const cost = others.reduce(
          (sum, p) => sum + overlap(candidate, p.box),
          0,
        );
        if (cost < best) {
          best = cost;
          x = candidate.x;
          y = candidate.y;
        }
      }
  }
  return fit(
    {
      width,
      height,
      x: (change.x ?? x) + (change.dx ?? 0),
      y: (change.y ?? y) + (change.dy ?? 0),
    },
    d,
  );
}

export function arrange(
  previous: Pane[],
  desktop: Desktop,
  changes: WindowChange[],
  custom?: { running: Running; title: string },
): Pane[] {
  let panes = previous;
  for (const change of changes) {
    const kind =
      change.target === 'active' ? panes.at(-1)?.kind : change.target;
    if (!kind) continue;
    const before = panes.find((w) => w.kind === kind);
    const others = panes.filter((w) => w.kind !== kind);
    if (change.action === 'close') {
      panes = others;
      continue;
    }
    if (change.action === 'focus') {
      if (before) panes = [...others, before];
      continue;
    }
    const generated = kind === 'custom' ? custom : undefined;
    if (kind === 'custom' && !before && !generated) continue;
    const w = (desktop.width - 48) / 2;
    const h = (desktop.height - 48) / 2;
    const base = before?.box ?? {
      x: 0,
      y: 0,
      width: Math.min(
        kind === 'custom' ? 580 : 438,
        w < 300 ? desktop.width - 32 : w,
      ),
      height:
        kind === 'calendar' || kind === 'history' || kind === 'analysis'
          ? Math.min(410, Math.max(270, h))
          : Math.min(550, desktop.height - 32),
    };
    const box = place(desktop, others, base, change, before?.box);
    const pane: Pane = {
      ...before,
      kind,
      box,
      title: generated?.title ?? before?.title ?? windowTitles[kind],
      date: change.date ?? before?.date,
      query: change.companyOrRole ?? before?.query,
      role: change.companyOrRole === undefined ? before?.role : undefined,
      running: generated?.running ?? before?.running,
    };
    panes = [...others, pane];
  }
  return panes;
}
