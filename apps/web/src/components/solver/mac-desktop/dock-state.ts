export function dockState(
  app: string,
  stack: readonly string[],
  minimized: readonly string[],
  hidden: boolean,
): 'minimized' | 'closed' | 'hidden' | 'active' | 'background' {
  if (minimized.includes(app)) {
    return 'minimized';
  }
  if (!stack.includes(app)) {
    return 'closed';
  }
  if (hidden) {
    return 'hidden';
  }
  return stack.at(-1) === app ? 'active' : 'background';
}

// x, y는 움직이지 않는 버튼 중심에서부터 버튼 폭과 높이 단위로 잰 거리다.
export function dockProximity(x: number, y: number): number {
  const distance = Math.hypot(x, y * 1.4);
  const t = Math.max(0, 1 - distance / 1.15);
  return t * t * (3 - 2 * t);
}
