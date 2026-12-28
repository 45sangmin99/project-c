import {
  bringToFront,
  MAIN_APPS,
  type AppId,
} from '../../../../components/solver/windows';

export const APPS = MAIN_APPS;
export type App = (typeof APPS)[number];

export type Tile =
  | 'full'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export function hasExampleApps(stack: readonly string[]): boolean {
  return (
    stack.includes('slack') && stack.includes('files') && stack.includes('orca')
  );
}

export function tileWindows(
  stack: readonly string[],
): Partial<Record<App, Tile>> {
  const visible = APPS.filter((app) => stack.includes(app));
  const [first, second] = visible;
  switch (visible.length) {
    case 1:
      return { [first]: 'full' };
    case 2:
      return { [first]: 'left', [second]: 'right' };
    case 3: {
      const main = visible.includes('orca') ? 'orca' : 'vsc';
      const [top, bottom] = visible.filter((app) => app !== main);
      return { [top]: 'top-left', [bottom]: 'bottom-left', [main]: 'right' };
    }
    case 4:
      return {
        slack: 'top-left',
        files: 'bottom-left',
        orca: 'top-right',
        vsc: 'bottom-right',
      };
    default:
      return {};
  }
}

// 타일링 중 포커스가 바뀌어도 자유 배치의 쌓임 순서는 유지한다.
export function tileStack(stack: AppId[], focus?: App): AppId[] {
  return focus && stack.includes(focus) ? bringToFront(stack, focus) : stack;
}
