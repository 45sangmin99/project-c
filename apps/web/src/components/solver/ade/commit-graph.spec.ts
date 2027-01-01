import { expect, it } from 'vitest';
import { countLanes, findAncestors, layGraph } from './commit-graph';
import type { Commit } from './git-state';

const commit = (id: string, ...parents: string[]): Commit => ({
  id,
  parents,
  author: '응시자',
  at: 0,
  message: id,
});

it('main은 맨 왼쪽에 두고, 갈라진 브랜치는 만나는 커밋에서 모은다', () => {
  // side가 main보다 새것이어도 main의 자리를 비워 둔다.
  const commits = [
    commit('side', 'root'),
    commit('main', 'root'),
    commit('root'),
  ];
  const rows = layGraph(commits, 'main');
  expect(rows.map((row) => row.lane)).toEqual([1, 0, 0]);
  expect(rows[0].above).toEqual([]);
  expect(rows[2].above).toEqual([
    { lane: 0, path: 'end' },
    { lane: 1, path: 'join' },
  ]);
  expect(rows[2].below).toEqual([]);
  expect(countLanes(rows)).toBe(2);
});

it('합친 커밋은 두 부모로 이어진다', () => {
  const commits = [
    commit('merge', 'a', 'b'),
    commit('b', 'root'),
    commit('a', 'root'),
    commit('root'),
  ];
  const rows = layGraph(commits, 'merge');
  expect(rows[0]).toMatchObject({ lane: 0, merged: [1], below: [0, 1] });
  expect(rows.map((row) => row.lane)).toEqual([0, 1, 0, 0]);
  expect([...findAncestors(commits, 'b')].sort()).toEqual(['b', 'root']);
});
