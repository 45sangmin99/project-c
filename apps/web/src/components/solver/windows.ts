export const APP_NAMES = {
  browser: '브라우저',
  slack: 'Slack',
  kakao: '카카오톡',
  github: 'GitHub',
  vsc: 'VS Code',
  orca: 'Orca',
  codex: 'Codex',
  claude: 'Claude',
  files: '프로젝트',
} as const;
export type AppId = keyof typeof APP_NAMES;
export const DOCK = [
  'browser',
  'slack',
  'kakao',
  'github',
  'vsc',
  'orca',
  'codex',
  'claude',
] as const;
export type Size = { readonly width: number; readonly height: number };
export type Bounds = Size & { readonly x: number; readonly y: number };

export function bringToFront(stack: AppId[], app: AppId): AppId[] {
  return stack.at(-1) === app
    ? stack
    : [...stack.filter((id) => id !== app), app];
}

function initialBounds(app: AppId, { width, height }: Size) {
  const isKakao = app === 'kakao';
  const isFiles = app === 'files';
  const isCode = app === 'vsc';
  const w = isKakao
    ? Math.min(410, Math.max(338, width * 0.44))
    : isFiles
      ? Math.min(490, width - 40)
      : isCode
        ? Math.min(width - 55, Math.max(575, width * 0.8), 1170)
        : Math.min(width - 108, Math.max(570, width * 0.79), 1050);
  const h = isKakao
    ? Math.min(640, height - 20)
    : isFiles
      ? Math.min(357, height - 34)
      : isCode
        ? Math.min(875, height - 22)
        : Math.min(790, height - Math.min(height * 0.1, 58));
  const offset =
    isKakao || isFiles ? 0 : app === 'slack' ? 37 : isCode ? 39 : 43;
  return {
    x: Math.max(12, (width - w) / 2 - offset),
    y: (height - h) / 2 + (app === 'slack' ? 7 : 0),
    width: w,
    height: h,
  };
}

export const MIN_WIDTH = 320;
export const MIN_HEIGHT = 265;

export function windowBounds(app: AppId, area: Size, saved?: Bounds): Bounds {
  const box = saved ?? initialBounds(app, area);
  const width = Math.min(
    area.width,
    Math.max(MIN_WIDTH, Math.round(box.width)),
  );
  const height = Math.min(
    area.height,
    Math.max(MIN_HEIGHT, Math.round(box.height)),
  );
  return {
    x: Math.max(0, Math.min(area.width - width, Math.round(box.x))),
    y: Math.max(0, Math.min(area.height - height, Math.round(box.y))),
    width,
    height,
  };
}
