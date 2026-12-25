import { expect, test } from 'vitest';
import { bringToFront, windowBounds, type AppId } from './windows';

test('창을 전환하거나 다시 열어도 같은 앱이 중복되지 않는다', () => {
  const stack: AppId[] = ['assistant', 'slack'];
  const next = bringToFront(stack, 'assistant');
  expect(next).toEqual(['slack', 'assistant']);
  expect(bringToFront(next, 'assistant')).toBe(next);
  expect(bringToFront(next, 'document')).toEqual([
    'slack',
    'assistant',
    'document',
  ]);
  expect(stack).toEqual(['assistant', 'slack']);
});

test('기본 배치에서는 두 창과 오른쪽 폴더가 겹치지 않는다', () => {
  for (const width of [721, 960, 1440, 1920]) {
    const area = { width, height: 620 };
    const slack = windowBounds('slack', area);
    const assistant = windowBounds('assistant', area);
    expect(slack.x + slack.width).toBeLessThan(assistant.x);
    expect(assistant.x + assistant.width).toBeLessThanOrEqual(width - 100);
  }
});

test('화면 축소 시 창을 작업 영역에 맞추고 확대하면 원래 좌표로 돌아간다', () => {
  const saved = { x: 840, y: 250, width: 600, height: 480 };
  expect(windowBounds('document', { width: 800, height: 400 }, saved)).toEqual({
    x: 200,
    y: 0,
    width: 600,
    height: 400,
  });
  expect(windowBounds('document', { width: 1500, height: 800 }, saved)).toEqual(
    saved,
  );
});
