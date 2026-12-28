import { afterEach, expect, test, vi } from 'vitest';
import { findPhotosByInvite } from '../identity/photo-api';
import { findRecord } from '../proctoring-api';
import { onLocked } from './reviewer-lock';

const respond = (status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status })),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

test('보고 있는 동안 로그인이 풀리면 알리고, 기록이 없는 것과 구별한다', async () => {
  const lock = vi.fn();
  const stop = onLocked(lock);

  respond(401);
  await expect(findRecord('1-c')).rejects.toThrow();
  await expect(findPhotosByInvite('1-c')).rejects.toThrow();
  expect(lock).toHaveBeenCalledTimes(2);

  respond(404);
  expect(await findRecord('1-c')).toBeNull();
  stop();
  respond(401);
  await expect(findRecord('1-c')).rejects.toThrow();
  expect(lock).toHaveBeenCalledTimes(2);
});
