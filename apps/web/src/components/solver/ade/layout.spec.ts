import { describe, expect, it } from 'vitest';
import {
  createLayout,
  findPane,
  type Layout,
  type LayoutAction,
  parseLayout,
  placePanes,
  reduceLayout,
  type Tab,
  tabKey,
} from './layout';

const chat: Tab = { kind: 'session', id: 'main' };
const file = (id: string): Tab => ({ kind: 'file', id });
const terminal: Tab = { kind: 'terminal', id: 'bash' };
const run = (layout: Layout, ...actions: LayoutAction[]) =>
  actions.reduce(reduceLayout, layout);
const keys = (layout: Layout, pane: string) =>
  findPane(layout, pane).tabs.map(tabKey);

describe('작업 칸 배치', () => {
  it('새 탭은 고른 칸의 보던 탭 옆에 연다', () => {
    const split = run(
      createLayout([chat, file('a')]),
      { type: 'split', pane: 'pane-1', direction: 'row' },
      { type: 'open', tab: file('b') },
    );
    expect(split.focus).toBe('pane-2');
    expect(keys(split, 'pane-2')).toEqual(['session:main', 'file:b']);
    const back = run(
      split,
      { type: 'focus', pane: 'pane-1' },
      { type: 'open', tab: file('c') },
    );
    expect(keys(back, 'pane-1')).toEqual(['file:a', 'file:c']);
  });

  it('새 탭을 오가다가 항목을 고르면 그 자리에서 열고 나머지 탭은 유지한다', () => {
    const first: Tab = { kind: 'start', id: 'a', tree: 'feature' };
    const second: Tab = { kind: 'start', id: 'b', tree: 'feature' };
    const layout = run(
      createLayout([chat]),
      { type: 'open', tab: first, pane: 'pane-1' },
      { type: 'open', tab: second, pane: 'pane-1' },
      { type: 'open', tab: chat },
      { type: 'open', tab: first },
    );
    expect(parseLayout(JSON.stringify(layout))).toEqual(layout);
    const opened = run(layout, { type: 'open', tab: file('a') });
    expect(keys(opened, opened.focus)).toEqual([
      'session:main',
      'file:a',
      'start:b',
    ]);
    expect(findPane(opened, opened.focus).active).toBe('file:a');
  });

  it('새 탭에서 다른 칸에 열린 문제를 고르면 빈 탭만 닫고 문제로 간다', () => {
    const problem: Tab = { kind: 'problem', id: 'problem' };
    const layout = run(
      createLayout([chat, problem]),
      { type: 'split', pane: 'pane-1', direction: 'row' },
      {
        type: 'open',
        tab: { kind: 'start', id: 'a', tree: 'main' },
        pane: 'pane-2',
      },
      { type: 'open', tab: problem, pane: 'pane-2' },
    );
    expect(layout.focus).toBe('pane-1');
    expect(keys(layout, 'pane-2')).toEqual(['session:main']);
    expect(keys(layout, 'pane-1')).toEqual(['problem:problem']);
  });

  it('이미 열린 탭은 다시 열지 않고 그 칸으로 간다', () => {
    const layout = run(
      createLayout([chat, file('a')]),
      { type: 'split', pane: 'pane-1', direction: 'row' },
      { type: 'open', tab: file('a') },
    );
    expect(layout.focus).toBe('pane-1');
    expect(layout.panes.flatMap((pane) => pane.tabs)).toHaveLength(2);
  });

  it('탭이 하나뿐인 칸을 나누면 빈 칸이 생기고, 파일은 터미널을 덮지 않는다', () => {
    const layout = run(createLayout([chat]), {
      type: 'open-below',
      tab: terminal,
      canSplit: true,
    });
    expect(keys(layout, layout.focus)).toEqual(['terminal:bash']);
    const opened = run(layout, { type: 'open', tab: file('a') });
    expect(keys(opened, 'pane-1')).toEqual(['session:main', 'file:a']);
    const empty = run(createLayout([chat]), {
      type: 'split',
      pane: 'pane-1',
      direction: 'column',
    });
    expect(keys(empty, empty.focus)).toEqual([]);
  });

  it('마지막 탭을 옮기거나 닫은 칸은 사라진다', () => {
    const split = run(createLayout([chat, file('a')]), {
      type: 'drop',
      key: 'file:a',
      pane: 'pane-1',
      zone: 'left',
    });
    const { panes } = placePanes(split);
    expect(panes.get('pane-2')?.left).toBe(0);
    expect(panes.get('pane-1')?.left).toBe(0.5);
    const joined = run(split, {
      type: 'drop',
      key: 'file:a',
      pane: 'pane-1',
      zone: 'center',
    });
    expect(joined.panes).toHaveLength(1);
    expect(run(split, { type: 'close', key: 'file:a' }).panes).toHaveLength(1);
    expect(
      run(createLayout([chat]), { type: 'close', key: 'session:main' }).panes,
    ).toEqual([{ id: 'pane-1', tabs: [], active: null }]);
  });

  it('칸을 닫으면 탭을 옆 칸으로 옮긴다', () => {
    const split = run(createLayout([chat, file('a')]), {
      type: 'split',
      pane: 'pane-1',
      direction: 'row',
    });
    const closed = run(split, { type: 'close-pane', pane: 'pane-1' });
    expect(closed.panes).toHaveLength(1);
    expect(keys(closed, closed.focus)).toEqual(['session:main', 'file:a']);
    expect(findPane(closed, closed.focus).active).toBe('session:main');
  });

  it('저장한 배치를 되살리고, 어긋난 값은 버린다', () => {
    const split = run(
      createLayout([chat, file('a'), terminal]),
      { type: 'split', pane: 'pane-1', direction: 'row' },
      { type: 'split', pane: 'pane-2', direction: 'column' },
    );
    expect(parseLayout(JSON.stringify(split))).toEqual(split);
    expect(parseLayout(JSON.stringify({ ...split, focus: 'x' }))).toBeNull();
    expect(
      parseLayout(JSON.stringify({ ...split, panes: split.panes.slice(1) })),
    ).toBeNull();
    expect(parseLayout('{')).toBeNull();
    const kept = run(split, {
      type: 'keep',
      isKept: (tab) => tab.kind !== 'terminal',
    });
    expect(kept.panes.flatMap((pane) => pane.tabs)).toHaveLength(2);
  });

  it('넓힌 칸만 보이고 다른 칸으로 가면 원래 크기로 돌린다', () => {
    const split = run(
      createLayout([chat, file('a')]),
      { type: 'split', pane: 'pane-1', direction: 'row' },
      { type: 'zoom', pane: 'pane-2' },
    );
    expect([...placePanes(split).panes.keys()]).toEqual(['pane-2']);
    const back = run(split, { type: 'open', tab: file('a') });
    expect(back.zoom).toBeNull();
    expect(placePanes(back).panes.size).toBe(2);
  });

  it('칸의 크기는 4분의 1보다 작아지지 않고 자리는 빈틈없이 이어진다', () => {
    const split = run(createLayout([chat, file('a'), file('b')]), {
      type: 'split',
      pane: 'pane-1',
      direction: 'row',
    });
    const nested = run(
      split,
      { type: 'split', pane: 'pane-1', direction: 'column' },
      { type: 'resize', split: 'split-2', ratio: 0.01 },
    );
    const { panes, gutters } = placePanes(nested);
    expect(gutters).toHaveLength(2);
    expect(panes.get('pane-1')?.width).toBe(0.25);
    const area = [...panes.values()].reduce(
      (sum, rect) => sum + rect.width * rect.height,
      0,
    );
    expect(area).toBeCloseTo(1);
  });
});
