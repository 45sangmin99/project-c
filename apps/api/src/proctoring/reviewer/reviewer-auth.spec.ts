import type { Request } from 'express';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { REVIEWER_COOKIE_NAME, ReviewerAuth } from './reviewer-auth.js';

const HOUR_MS = 60 * 60 * 1000;

let auth: ReviewerAuth;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('REVIEWER_PASSWORD', '첫 비밀번호');
  auth = new ReviewerAuth();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const isReviewer = (token: string | undefined, checker = auth) =>
  checker.isReviewer({
    headers:
      token === undefined ? {} : { cookie: `${REVIEWER_COOKIE_NAME}=${token}` },
  } as unknown as Request);

async function login(): Promise<string> {
  const result = await auth.login('첫 비밀번호');
  if (result.status !== 'accepted') {
    throw new Error(result.status);
  }
  return result.token;
}

test('비밀번호가 맞으면 12시간 동안 담당자로 본다', async () => {
  const token = await login();
  expect(await isReviewer(token)).toBe(true);

  vi.advanceTimersByTime(12 * HOUR_MS - 1);
  expect(await isReviewer(token)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(await isReviewer(token)).toBe(false);
});

test('쿠키가 없거나 만료 시각을 고친 쿠키는 거절한다', async () => {
  const [expiresAt, signature] = (await login()).split('.');

  expect(await isReviewer(undefined)).toBe(false);
  expect(await isReviewer('')).toBe(false);
  expect(await isReviewer(expiresAt)).toBe(false);
  expect(await isReviewer(`${Number(expiresAt) + HOUR_MS}.${signature}`)).toBe(
    false,
  );
});

test('비밀번호를 바꾸고 다시 켜면 앞서 준 쿠키는 무효다', async () => {
  const token = await login();
  expect(await isReviewer(token, new ReviewerAuth())).toBe(true);

  vi.stubEnv('REVIEWER_PASSWORD', '새 비밀번호');
  expect(await isReviewer(token, new ReviewerAuth())).toBe(false);
});

test('1분에 다섯 번 틀리면 맞는 비밀번호도 받지 않고, 1분이 지나면 다시 받는다', async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    expect(await auth.login('틀린 비밀번호')).toEqual({ status: 'wrong' });
  }
  expect(await auth.login('틀린 비밀번호')).toEqual({ status: 'limited' });
  expect(await auth.login('첫 비밀번호')).toEqual({ status: 'limited' });

  vi.advanceTimersByTime(60_000);
  expect((await auth.login('첫 비밀번호')).status).toBe('accepted');
});
