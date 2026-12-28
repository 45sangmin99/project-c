import type { Bounds, Size } from '../windows';

export const EDGES = ['n', 'e', 's', 'w', 'ne', 'se', 'sw', 'nw'] as const;
export type Edge = (typeof EDGES)[number];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function fitWindow(box: Bounds, area: Size): Bounds {
  const width = Math.min(box.width, area.width);
  const height = Math.min(box.height, area.height);
  return {
    width,
    height,
    x: clamp(box.x, 0, area.width - width),
    y: clamp(box.y, 0, area.height - height),
  };
}

interface ResizeOptions {
  readonly start: Bounds;
  readonly edge: Edge;
  readonly delta: { readonly x: number; readonly y: number };
  readonly minimum: Size;
  readonly area: Size;
}

export function resizeWindow({
  start,
  edge,
  delta,
  minimum,
  area,
}: ResizeOptions): Bounds {
  // 작은 화면에서 자동 배치된 창은 첫 드래그 때 반대쪽 변이 밀리지 않게 한다.
  const minWidth = Math.min(start.width, minimum.width);
  const minHeight = Math.min(start.height, minimum.height);
  let left = start.x;
  let top = start.y;
  let right = left + start.width;
  let bottom = top + start.height;
  if (edge.includes('w')) {
    left = clamp(left + delta.x, 0, right - minWidth);
  }
  if (edge.includes('e')) {
    right = clamp(right + delta.x, left + minWidth, area.width);
  }
  if (edge.includes('n')) {
    top = clamp(top + delta.y, 0, bottom - minHeight);
  }
  if (edge.includes('s')) {
    bottom = clamp(bottom + delta.y, top + minHeight, area.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
