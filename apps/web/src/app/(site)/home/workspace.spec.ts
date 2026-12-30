import { describe, expect, it } from 'vitest';
import type { Pane } from './home-schema';
import { openPane, restorePanes } from './workspace';

const desktop = { width: 1000, height: 900 };

describe('openPane', () => {
  it('새 창은 열려 있는 창과 겹치지 않는 곳에 둔다', () => {
    const [calendar, history] = openPane(
      openPane([], desktop, 'calendar'),
      desktop,
      'history',
    );
    expect(history.box.x + history.box.width).toBeLessThan(calendar.box.x);
  });

  it('이미 열린 창은 자리와 검색어를 지키고 맨 앞으로 온다', () => {
    const jobs: Pane = {
      kind: 'jobs',
      box: { x: 40, y: 50, width: 400, height: 500 },
      query: '토스',
    };
    const panes = openPane(
      openPane([jobs], desktop, 'calendar'),
      desktop,
      'jobs',
    );
    expect(panes.map(({ kind }) => kind)).toEqual(['calendar', 'jobs']);
    expect(panes[1]).toMatchObject(jobs);
  });

  it('달력은 고른 날짜로 연다', () => {
    const panes = openPane([], desktop, 'calendar', '2027-01-06');
    expect(panes[0].date).toBe('2027-01-06');
    expect(openPane(panes, desktop, 'calendar')[0].date).toBe('2027-01-06');
  });
});

describe('restorePanes', () => {
  it('저장한 창을 되살린다', () => {
    const panes = openPane([], desktop, 'problems');
    expect(restorePanes(JSON.stringify(panes))).toEqual(panes);
  });

  it.each([
    null,
    '{',
    '[{"kind":"custom","box":{"x":0,"y":0,"width":300,"height":300}}]',
  ])('저장한 값이 없거나 지금 쓰지 않는 창이면 비운다: %s', (raw) => {
    expect(restorePanes(raw)).toEqual([]);
  });
});
