import { expect, test } from 'vitest';
import { getPhonePhase } from './phone-phase';

const session = {
  id: '019b5a00-0000-7000-8000-000000000000',
  mode: 'exam',
  startedAt: null,
  endedAt: null,
  serverTime: '2026-12-26T09:00:00.000Z',
} as const;
const startedAt = '2026-12-26T09:00:00.000Z';
const endedAt = '2026-12-26T10:00:00.000Z';
const connected = {
  link: 'connected',
  session,
  stream: null,
  isFinished: false,
  isResumed: true,
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
} as const;
const stream = {} as MediaStream;

test('연결, 카메라, 시작 기다림, 녹화 순서로 넘어간다', () => {
  expect(getPhonePhase({ ...connected, link: 'connecting' })).toBe(
    'connecting',
  );
  expect(getPhonePhase({ ...connected, session: null })).toBe('connecting');
  expect(getPhonePhase(connected)).toBe('camera');
  expect(getPhonePhase({ ...connected, stream })).toBe('waiting');
  const started = { ...connected, session: { ...session, startedAt } };
  expect(getPhonePhase({ ...started, stream })).toBe('recording');
  // 녹화하다가 카메라를 잃으면 다시 켜게 한다.
  expect(getPhonePhase(started)).toBe('camera');
});

test('남은 영상을 모두 보내기 전에는 닫아도 된다고 하지 않는다', () => {
  const ended = {
    ...connected,
    session: { ...session, startedAt, endedAt },
    isFinished: true,
  };
  const upload = { pendingCount: 1, isComplete: false, isRetrying: true };

  expect(getPhonePhase({ ...ended, isFinished: false })).toBe('sending');
  expect(getPhonePhase({ ...ended, isResumed: false })).toBe('sending');
  expect(getPhonePhase({ ...ended, upload })).toBe('sending');
  expect(getPhonePhase(ended)).toBe('done');
});
