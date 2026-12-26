import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, test, vi } from 'vitest';
import { findPhotosByInvite } from '../identity/photo-api';
import {
  checkReviewer,
  findRecord,
  loginReviewer,
  RequestError,
} from '../proctoring-api';
import { describeLoginFailure, ReviewerGate } from './reviewer-gate';
import { onLocked } from './reviewer-lock';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('../../ui/button', () => ({ Button: 'button' }));
vi.mock('../../ui/fields', () => ({ Field: 'label', TextInput: 'input' }));

const respond = (status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

test('로그인했는지 확인하기 전에는 감독 기록을 그리지 않는다', () => {
  const page = renderToStaticMarkup(
    createElement(ReviewerGate, null, '지원자의 영상'),
  );

  expect(page).not.toContain('지원자의 영상');
});

test('로그인하지 않았으면 false로 알리고, 다른 오류와 구별한다', async () => {
  respond(204);
  expect(await checkReviewer()).toBe(true);
  respond(401);
  expect(await checkReviewer()).toBe(false);
  respond(500);
  await expect(checkReviewer()).rejects.toThrow();
});

test('보고 있는 동안 로그인이 만료되면 비밀번호를 다시 묻게 알린다', async () => {
  const lock = vi.fn();
  const stop = onLocked(lock);

  respond(401);
  await expect(findRecord({ type: 'invite', token: '1-c' })).rejects.toThrow();
  await expect(findPhotosByInvite('1-c')).rejects.toThrow();
  expect(lock).toHaveBeenCalledTimes(2);

  respond(404);
  await findRecord({ type: 'invite', token: '1-c' });
  stop();
  respond(401);
  await expect(loginReviewer('틀림')).rejects.toThrow();
  expect(lock).toHaveBeenCalledTimes(2);
});

test('틀린 비밀번호와 너무 많은 시도를 구별해 알린다', () => {
  vi.stubGlobal('reportError', vi.fn());
  expect(describeLoginFailure(new RequestError(401))).toBe(
    '비밀번호가 맞지 않습니다.',
  );
  expect(describeLoginFailure(new RequestError(429))).toContain('1분 뒤에');
  expect(describeLoginFailure(new TypeError('끊김'))).toContain('다시 눌러');
});
