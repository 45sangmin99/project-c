import { expect, it } from 'vitest';
import {
  parsePreview,
  prettify,
  previewId,
  previewTree,
  toPath,
  visit,
} from './preview-state';

it('적은 주소에서 경로만 쓴다', () => {
  expect(toPath('')).toBe('/');
  expect(toPath(' orders?id=1 ')).toBe('/orders?id=1');
  expect(toPath('http://localhost:3000/orders#a')).toBe('/orders');
  expect(toPath('//example.com/a')).toBe('/example.com/a');
  expect(toPath('/책')).toBe('/책');
});

it('최근에 본 경로를 겹치지 않게 앞에 둔다', () => {
  const state = ['/a', '/b', '/a'].reduce(visit, parsePreview(null));
  expect(state.path).toBe('/a');
  expect(state.recent).toEqual(['/a', '/b']);
  expect(parsePreview(JSON.stringify({ path: 'x' }))).toEqual({
    path: '/',
    recent: [],
  });
});

it('JSON은 줄을 나누되 값이 달라지면 그대로 둔다', () => {
  expect(prettify('{"a":[1]}', 'application/json')).toBe(
    '{\n  "a": [\n    1\n  ]\n}',
  );
  const big = '{"id":12345678901234567890}';
  expect(prettify(big, 'application/json')).toBe(big);
  expect(prettify('{"a":1}', 'text/plain')).toBe('{"a":1}');
});

it('탭의 번호에서 워크트리를 다시 읽는다', () => {
  expect(previewTree(previewId('fix-returned'))).toBe('fix-returned');
});
