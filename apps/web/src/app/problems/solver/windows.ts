export type AppId = 'files' | 'slack' | 'assistant' | 'document';
export type Size = { width: number; height: number };
export type Bounds = Size & { x: number; y: number };

export function bringToFront(stack: AppId[], app: AppId): AppId[] {
  return stack.at(-1) === app
    ? stack
    : [...stack.filter((id) => id !== app), app];
}

// Coordinates are relative to the desktop area above the Dock.
export function windowBounds(app: AppId, area: Size, saved?: Bounds): Bounds {
  const { width, height } = area;
  const gap = Math.min(30, Math.round(width * 0.02));
  const top = Math.min(36, Math.round(height * 0.05));
  const column = Math.floor((width - gap * 3 - 100) / 2);
  const initial =
    app === 'slack' || app === 'assistant'
      ? {
          x: app === 'slack' ? gap : column + gap * 2,
          y: app === 'slack' ? top : top + 8,
          width: column,
          height: height - top * 2,
        }
      : {
          x: Math.round(width * (app === 'files' ? 0.09 : 0.22)),
          y: Math.round(height * 0.1),
          width: app === 'files' ? 380 : Math.round(width * 0.56),
          height: Math.round(height * 0.8),
        };
  const box = saved ?? initial;
  const w = Math.min(width, Math.max(288, box.width));
  const h = Math.min(height, Math.max(290, box.height));
  return {
    x: Math.max(0, Math.min(width - w, box.x)),
    y: Math.max(0, Math.min(height - h, box.y)),
    width: w,
    height: h,
  };
}
