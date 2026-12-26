import type { Request } from 'express';
import { expect, test } from 'vitest';
import { isFromThisComputer } from './session-access.js';

function createRequest(
  remoteAddress: string,
  headers: Record<string, string> = {},
): Request {
  return { socket: { remoteAddress }, headers } as unknown as Request;
}

test('이 컴퓨터에서 온 요청만 담당자로 본다', () => {
  expect(isFromThisComputer(createRequest('127.0.0.1'))).toBe(true);
  expect(isFromThisComputer(createRequest('::ffff:127.0.0.1'))).toBe(true);
  expect(
    isFromThisComputer(createRequest('::1', { 'x-forwarded-for': '::1' })),
  ).toBe(true);
  expect(isFromThisComputer(createRequest('192.168.0.5'))).toBe(false);
});

test('다른 곳에서 온 요청을 전달받았으면 거절한다', () => {
  expect(
    isFromThisComputer(
      createRequest('127.0.0.1', { 'x-forwarded-for': '203.0.113.7' }),
    ),
  ).toBe(false);
  expect(
    isFromThisComputer(
      createRequest('127.0.0.1', {
        'x-forwarded-for': '127.0.0.1, 203.0.113.7',
      }),
    ),
  ).toBe(false);
  expect(
    isFromThisComputer(
      createRequest('127.0.0.1', { 'cf-connecting-ip': '203.0.113.7' }),
    ),
  ).toBe(false);
});
