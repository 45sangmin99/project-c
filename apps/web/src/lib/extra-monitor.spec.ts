import { afterEach, expect, test, vi } from 'vitest';
import { isExtraMonitorAllowed } from './extra-monitor';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

test.each([
  ['끝나기 전', '2027-01-22T17:59:59+09:00', true],
  ['끝난 때', '2027-01-22T18:00:00+09:00', false],
])('적은 시각까지만 모니터를 여러 대 허용한다: %s', (_, now, expected) => {
  vi.useFakeTimers({ now: new Date(now) });
  vi.stubEnv('EXTRA_MONITOR_UNTIL', '2027-01-22T18:00:00+09:00');
  expect(isExtraMonitorAllowed()).toBe(expected);
});

test.each([undefined, '', '내일까지'])(
  '값이 없거나 잘못되면 허용하지 않는다: %s',
  (until) => {
    vi.stubEnv('EXTRA_MONITOR_UNTIL', until);
    expect(isExtraMonitorAllowed()).toBe(false);
  },
);
