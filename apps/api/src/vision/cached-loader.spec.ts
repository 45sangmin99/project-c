import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { CachedLoader } from './cached-loader.js';
import { ModelUnavailableError } from './errors.js';

beforeAll(() => {
  Logger.overrideLogger(false);
});

afterAll(() => {
  Logger.overrideLogger(['log', 'warn', 'error']);
});

test('함께 불러도 한 번만 준비한다', async () => {
  const load = vi.fn(async () => '모델');
  const loader = new CachedLoader(load);

  expect(await Promise.all([loader.get(), loader.get()])).toEqual([
    '모델',
    '모델',
  ]);
  expect(load).toHaveBeenCalledOnce();
});

test('실패하면 60초 뒤에 다시 준비한다', async () => {
  vi.useFakeTimers();
  try {
    const load = vi
      .fn(async () => '모델')
      .mockRejectedValueOnce(new Error('연결 실패'));
    const loader = new CachedLoader(load);
    await expect(loader.get()).rejects.toThrow(ModelUnavailableError);

    vi.advanceTimersByTime(59_000);
    await expect(loader.get()).rejects.toThrow(ModelUnavailableError);
    expect(load).toHaveBeenCalledOnce();

    vi.advanceTimersByTime(1_000);
    expect(await loader.get()).toBe('모델');
  } finally {
    vi.useRealTimers();
  }
});
