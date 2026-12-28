import { expect, test } from 'vitest';
import {
  dockProximity,
  dockState,
} from '../../../../components/solver/mac-desktop/dock-state';
import type { AppId } from '@/components/solver/windows';
import { APPS, hasExampleApps, tileStack, tileWindows } from './workspace';

test('모아보기는 열린 창만 배치하고 두 창은 같은 크기로 나눈다', () => {
  expect(tileWindows([])).toEqual({});
  for (const app of APPS) {
    expect(tileWindows([app])).toEqual({ [app]: 'full' });
  }
  expect(tileWindows(['files', 'slack'])).toEqual({
    slack: 'left',
    files: 'right',
  });
  expect(tileWindows(['vsc', 'orca'])).toEqual({ orca: 'left', vsc: 'right' });
});

test('세 창에서는 Orca 또는 공지문에 오른쪽 열을 배정한다', () => {
  const left = { slack: 'top-left', files: 'bottom-left' };
  expect(tileWindows(['orca', 'files', 'slack'])).toEqual({
    ...left,
    orca: 'right',
  });
  expect(tileWindows(['slack', 'vsc', 'files'])).toEqual({
    ...left,
    vsc: 'right',
  });
  expect(tileWindows(['files', 'orca', 'vsc'])).toEqual({
    files: 'top-left',
    vsc: 'bottom-left',
    orca: 'right',
  });
});

test('네 창은 열거나 포커스한 순서와 무관하게 같은 자리를 유지한다', () => {
  const layout = {
    slack: 'top-left',
    files: 'bottom-left',
    orca: 'top-right',
    vsc: 'bottom-right',
  };
  expect(tileWindows(APPS)).toEqual(layout);
  expect(tileWindows([...APPS].reverse())).toEqual(layout);
});

test('타일링에서 창을 선택해도 자유 배치의 앞뒤 순서는 보존된다', () => {
  const free: AppId[] = ['files', 'slack', 'orca'];
  expect(tileStack(free, 'files')).toEqual(['slack', 'orca', 'files']);
  expect(tileStack(free)).toEqual(['files', 'slack', 'orca']);
  expect(tileStack(free, 'vsc')).toEqual(free);
});

test('모든 조합에서 창을 추가하거나 빼면 중복이나 빈 자리 없이 재배치한다', () => {
  for (let mask = 0; mask < 16; mask++) {
    const visible = APPS.filter((_, i) => mask & (1 << i));
    const tiles = tileWindows(visible);
    expect(Object.keys(tiles)).toEqual(expect.arrayContaining(visible));
    expect(new Set(Object.values(tiles)).size).toBe(visible.length);
    expect(tileWindows([...visible].reverse())).toEqual(tiles);
  }
});

test('세 도구를 모두 열어야 예시를 제공하고 창의 순서는 무관하다', () => {
  expect(hasExampleApps(['slack', 'files', 'orca'])).toBe(true);
  expect(hasExampleApps(['orca', 'vsc', 'files', 'slack'])).toBe(true);
  expect(hasExampleApps(['orca', 'files', 'vsc'])).toBe(false);
  expect(hasExampleApps(['slack', 'vsc', 'files'])).toBe(false);
});

test('Dock은 맨 앞 창만 최소화하고 뒤의 창은 앞으로 가져온다', () => {
  const stack = ['slack', 'files'];
  const minimized = ['orca'];
  expect(dockState('files', stack, minimized, false)).toBe('active');
  expect(dockState('slack', stack, minimized, false)).toBe('background');
  expect(dockState('orca', stack, minimized, false)).toBe('minimized');
  expect(dockState('vsc', stack, minimized, false)).toBe('closed');
  expect(dockState('files', stack, minimized, true)).toBe('hidden');
});

test('최소화한 Orca는 예시와 타일에서 빠지고 복원하면 다시 포함된다', () => {
  const visible = ['slack', 'files'];
  const restored = [...visible, 'orca'];
  expect(hasExampleApps(visible)).toBe(false);
  expect(tileWindows(visible)).not.toHaveProperty('orca');
  expect(hasExampleApps(restored)).toBe(true);
  expect(tileWindows(restored).orca).toBe('right');
});

test('Dock 가장자리에서 아이콘 중심으로 갈수록 강조가 부드럽게 커진다', () => {
  expect(dockProximity(0, 0)).toBe(1);
  expect(dockProximity(0, 0.7)).toBeLessThan(0.1);
  expect(dockProximity(0, 0.5)).toBeLessThan(dockProximity(0, 0.25));
  expect(dockProximity(1, 0)).toBeLessThan(0.05);
  expect(dockProximity(2, 0)).toBe(0);
});

test('두 아이콘 사이에는 양쪽이 균등하게 반응하고 경계를 넘을 때 끊기지 않는다', () => {
  expect(dockProximity(-0.5, 0)).toBe(dockProximity(0.5, 0));
  for (let step = 1; step <= 120; step++) {
    const x = step / 100;
    const weight = dockProximity(x, 0);
    expect(weight).toBe(dockProximity(-x, 0));
    expect(weight).toBeLessThanOrEqual(dockProximity(x - 0.01, 0));
    expect(dockProximity(x - 0.01, 0) - weight).toBeLessThan(0.015);
  }
});
