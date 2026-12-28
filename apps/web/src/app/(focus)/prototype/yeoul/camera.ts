import type { App } from './chrome';

export interface SavedWindow {
  readonly app: App;
  readonly box: DOMRect;
  readonly content: HTMLElement;
}

export function captureWindows(
  area: HTMLElement | null,
  apps: readonly App[],
): SavedWindow[] {
  const windows: SavedWindow[] = [];
  for (const app of apps) {
    const element = area?.querySelector<HTMLElement>(`[data-window="${app}"]`);
    if (!element || getComputedStyle(element).visibility === 'hidden') continue;
    const content = element.cloneNode(true);
    if (!(content instanceof HTMLElement)) continue;
    const box = element.getBoundingClientRect();
    content.removeAttribute('data-window');
    content.inert = true;
    Object.assign(content.style, {
      width: box.width + 'px',
      height: box.height + 'px',
      top: 0,
      left: 0,
      margin: 0,
      transform: 'none',
      boxShadow: 'none',
    });
    content
      .querySelectorAll('[id]')
      .forEach((node) => node.removeAttribute('id'));

    windows.push({ app, box, content });
  }
  return windows;
}

export interface View {
  readonly lens: DOMRect;
  readonly grid: readonly DOMRect[];
}

export type Shot = 'desk' | 'spread' | 'focus' | 'grid';

// 모든 창의 좌표를 같은 렌즈 중심에서 계산한다.
function position(index: number, lens: DOMRect) {
  return {
    x: (index % 2 === 0 ? -1 : 1) * lens.width * 0.55,
    y: (index < 2 ? -1 : 1) * lens.height * 0.56,
    z: [195, -180, -70, 125][index],
  };
}

function fit(box: DOMRect, lens: DOMRect) {
  const x = box.left + box.width / 2 - lens.left - lens.width / 2;
  const y = box.top + box.height / 2 - lens.top - lens.height / 2;
  return `translate3d(${x}px,${y}px,0px) rotateY(0deg) rotateX(0deg) scale(${box.width / lens.width},${box.height / lens.height})`;
}

export function planeTransform({
  view,
  index,
  shot,
  source,
  active,
}: {
  readonly view: View;
  readonly index: number;
  readonly shot: Shot;
  readonly source?: DOMRect;
  readonly active: boolean;
}): string {
  const { lens, grid } = view;
  if (shot === 'desk' && source) return fit(source, lens);
  if (shot === 'grid') return fit(grid[index], lens);
  const { x, y, z } = position(index, lens);
  const face = shot === 'focus' && active;
  const depth = shot === 'focus' && !active ? z - 440 : z;
  const ratio =
    source && shot === 'spread'
      ? source.width / source.height / (lens.width / lens.height)
      : 1;
  const yaw = face ? 0 : index % 2 === 0 ? 13 : -13;
  return `translate3d(${x}px,${y}px,${depth}px) rotateY(${yaw}deg) rotateX(${face ? 0 : -6}deg) scale(${Math.min(1, ratio)},${Math.min(1, 1 / ratio)})`;
}

export function cameraTransform(
  shot: Shot,
  index: number,
  lens: DOMRect,
): string {
  if (shot === 'spread')
    return 'translate3d(0px,0px,-1050px) rotateX(-9deg) rotateY(13deg)';
  if (shot === 'focus') {
    const { x, y, z } = position(index, lens);
    return `translate3d(${-x}px,${-y}px,${-z}px) rotateX(0deg) rotateY(0deg)`;
  }
  return 'translate3d(0px,0px,0px) rotateX(0deg) rotateY(0deg)';
}
