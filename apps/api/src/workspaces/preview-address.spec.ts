import { expect, test } from 'vitest';
import { PreviewAddress } from './preview-address.js';

const id = '0b0f3a52-6c1f-4d0e-9f43-0a7f7f0a1c2d';
const address = new PreviewAddress('https://{id}.preview.test', 'secret');

test('응시와 포트마다 다른 주소를 만들고 되읽는다', () => {
  const origin = address.originOf(id, 5173);
  const { host } = new URL(origin);
  // 도메인 이름의 한 마디는 63자를 넘을 수 없다.
  expect(host.split('.')[0].length).toBeLessThanOrEqual(63);
  expect(address.parse(host)).toEqual({ attemptId: id, port: 5173 });
  expect(address.parse(host.toUpperCase())).toEqual({
    attemptId: id,
    port: 5173,
  });
  expect(address.originOf(id, 3000)).not.toBe(origin);
});

test('포트나 응시 번호를 고친 주소와 다른 키로 만든 주소를 받지 않는다', () => {
  const { host } = new URL(address.originOf(id, 5173));
  const changed = host.slice(0, 32) + '1435'.replace('5', '6') + host.slice(36);
  expect(address.parse(changed)).toBeNull();
  expect(address.parse('f' + host.slice(1))).toBeNull();
  expect(address.parse('abc.preview.test')).toBeNull();
  expect(address.matches('abc.preview.test')).toBe(true);
  expect(address.parse(host.replace('preview.test', 'other.test'))).toBeNull();
  expect(address.parse(undefined)).toBeNull();
  const other = new PreviewAddress('https://{id}.preview.test', 'other');
  expect(other.parse(host)).toBeNull();
});

test('이름이 들어갈 자리가 없는 설정은 켜지지 않는다', () => {
  for (const template of [
    'https://preview.test',
    'https://preview.test/{id}',
    '{id}.preview.test',
  ]) {
    expect(() => new PreviewAddress(template, 'secret')).toThrow();
  }
});
