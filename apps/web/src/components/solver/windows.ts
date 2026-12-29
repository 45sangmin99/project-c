export const APP_NAMES = {
  browser: '브라우저',
  slack: 'Slack',
  kakao: '카카오톡',
  github: 'GitHub',
  vsc: 'VS Code',
  orca: 'RAON',
  codex: 'Codex',
  claude: 'Claude',
  files: 'Finder',
} as const;
export type AppId = keyof typeof APP_NAMES;
export const MAIN_APPS = ['slack', 'files', 'orca', 'vsc'] as const;
export const OTHER_APPS = [
  'browser',
  'kakao',
  'github',
  'codex',
  'claude',
] as const;
export const DOCK = [...MAIN_APPS, ...OTHER_APPS] as const;
export type Size = { readonly width: number; readonly height: number };
export type Bounds = Size & { readonly x: number; readonly y: number };

export function bringToFront(stack: AppId[], app: AppId): AppId[] {
  return stack.at(-1) === app
    ? stack
    : [...stack.filter((id) => id !== app), app];
}

// 자료와 대화는 왼쪽, 작업 중인 문서는 오른쪽에 열어 다른 창의 제목줄을 남긴다.
function initialBounds(app: AppId, { width, height }: Size): Bounds {
  const medium = width < 1000;
  switch (app) {
    case 'slack':
      return {
        x: medium ? 0 : width * 0.02,
        y: height * 0.03,
        width: width * (medium ? 0.64 : 0.56),
        height: height * 0.58,
      };
    case 'files': {
      const h = Math.min(height, Math.max(height * 0.38, 280));
      return {
        x: width * (medium ? 0.04 : 0.06),
        y: height * 0.98 - h,
        width: width * (medium ? 0.6 : 0.51),
        height: h,
      };
    }
    case 'orca': {
      const w = Math.max(540, width * (medium ? 0.64 : 0.53));
      return {
        x: width * (medium ? 1 : 0.98) - w,
        y: height * 0.13,
        width: w,
        height: height * 0.74,
      };
    }
    case 'vsc': {
      const w = Math.min(width - 24, Math.max(575, width * 0.8), 1170);
      const h = Math.min(875, height - 22);
      return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
    }
    case 'kakao': {
      const w = Math.min(405, width - 40);
      const h = Math.min(624, height - 20);
      return { x: width - w - 20, y: (height - h) / 2, width: w, height: h };
    }
    case 'browser':
    case 'github':
    case 'codex':
    case 'claude': {
      const w = Math.min(width - 64, Math.max(570, width * 0.7), 1050);
      const h = Math.min(790, height * 0.8);
      const offset = ['browser', 'github', 'codex', 'claude'].indexOf(app);
      const fraction = (offset + 1) / 5;
      return {
        x: (width - w) * fraction,
        y: (height - h) * fraction,
        width: w,
        height: h,
      };
    }
    default:
      throw new Error(`알 수 없는 앱: ${app satisfies never}`);
  }
}

export const MIN_WIDTH = 320;
export const MIN_HEIGHT = 265;

export function minimumHeight(app: AppId): number {
  if (app === 'files') {
    return 160;
  }
  if (app === 'orca') {
    return 340;
  }
  return MIN_HEIGHT;
}

export function windowBounds(app: AppId, area: Size, saved?: Bounds): Bounds {
  const box = saved ?? initialBounds(app, area);
  const width = Math.min(
    area.width,
    Math.max(MIN_WIDTH, Math.round(box.width)),
  );
  const height = Math.min(
    area.height,
    Math.max(minimumHeight(app), Math.round(box.height)),
  );
  return {
    x: Math.max(0, Math.min(area.width - width, Math.round(box.x))),
    y: Math.max(0, Math.min(area.height - height, Math.round(box.y))),
    width,
    height,
  };
}
