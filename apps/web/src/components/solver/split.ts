export type Edge = 'left' | 'right' | 'top' | 'bottom';

export type Point = { clientX: number; clientY: number };
const MIN_PANE_SIZE = 210;

type Bounds = { left: number; top: number; width: number; height: number };

export function isStacked(edge: Edge): boolean {
  return edge === 'top' || edge === 'bottom';
}

export function isReversed(edge: Edge): boolean {
  return edge === 'left' || edge === 'top';
}

export function oppositeEdge(edge: Edge): Edge {
  return (
    { left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const
  )[edge];
}

// Each edge is a drop target. The middle defaults to a column on wide screens.
export function getDropEdge(
  point: Point,
  bounds: Bounds,
  isMobile: boolean,
): Edge | null {
  const x = (point.clientX - bounds.left) / bounds.width;
  const y = (point.clientY - bounds.top) / bounds.height;
  if (
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    x < 0 ||
    x > 1 ||
    y < 0 ||
    y > 1
  ) {
    return null;
  }
  if (isMobile || Math.min(y, 1 - y) < Math.min(0.24, x, 1 - x)) {
    return y < 0.5 ? 'top' : 'bottom';
  }
  return x < 0.5 ? 'left' : 'right';
}

export function getSplitLimits(length: number): { min: number; max: number } {
  const min = Math.max(
    25,
    Math.min(50, Math.ceil((100 * MIN_PANE_SIZE) / Math.max(1, length))),
  );
  return { min, max: 100 - min };
}
