import { expect, test } from 'vitest';
import { getCameraUse, getPhonePhase, getVisionTask } from './phone-phase';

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
  isCameraOpening: false,
  idCard: 'uploaded',
  isIdCardOpen: false,
  isIdCardOut: false,
  isDeskOpen: false,
  isSurroundingsOpen: false,
  isPlacementOpen: false,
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

test('시작하기 전에는 카메라를 켠 다음 신분증을 찍는다', () => {
  const missing = {
    ...connected,
    idCard: 'missing',
    isIdCardOpen: true,
  } as const;
  expect(getPhonePhase(missing)).toBe('camera');
  expect(getPhonePhase({ ...missing, stream })).toBe('id-card');
  // 앞뒤 카메라를 바꾸는 동안에도 이어진다.
  expect(getPhonePhase({ ...missing, isCameraOpening: true })).toBe('id-card');
  // 올렸는지 아직 모르면 어느 쪽도 보여 주지 않는다.
  expect(getPhonePhase({ ...connected, stream, idCard: 'unknown' })).toBe(
    'connecting',
  );
  // 연습에서 건너뛰었다.
  expect(getPhonePhase({ ...missing, stream, isIdCardOpen: false })).toBe(
    'waiting',
  );
});

test('신분증을 치운 다음에 책상, 주변, 배치를 차례로 한다', () => {
  const left = {
    ...connected,
    stream,
    isDeskOpen: true,
    isSurroundingsOpen: true,
    isPlacementOpen: true,
  } as const;
  expect(getPhonePhase({ ...left, isIdCardOpen: true })).toBe('id-card');
  // 꺼낸 신분증은 책상 화면에서 다른 물건과 함께 치웠는지 묻는다.
  expect(getPhonePhase({ ...left, isIdCardOut: true })).toBe('desk');
  // 책상을 건너뛰어도 신분증은 치워야 배치로 넘어간다.
  expect(getPhonePhase({ ...left, isDeskOpen: false, isIdCardOut: true })).toBe(
    'id-card-out',
  );
  expect(getPhonePhase(left)).toBe('desk');
  expect(getPhonePhase({ ...left, stream: null })).toBe('camera');
  // 앞뒤 카메라를 바꾸는 동안에도 찍은 것을 잃지 않는다.
  expect(getPhonePhase({ ...left, stream: null, isCameraOpening: true })).toBe(
    'desk',
  );
  const deskDone = { ...left, isDeskOpen: false };
  expect(getPhonePhase(deskDone)).toBe('surroundings');
  expect(getPhonePhase({ ...deskDone, isSurroundingsOpen: false })).toBe(
    'placement',
  );
  const started = { ...left, session: { ...session, startedAt } };
  expect(getPhonePhase(started)).toBe('recording');
});

test('시작한 뒤에 연결하면 신분증을 묻지 않고, 꺼낸 채로 시작하면 치우게 한다', () => {
  const started = {
    ...connected,
    stream,
    session: { ...session, startedAt },
    idCard: 'unknown',
  } as const;
  expect(getPhonePhase(started)).toBe('recording');
  expect(getPhonePhase({ ...started, isIdCardOut: true })).toBe('id-card-out');
});

test('신분증을 꺼냈으면 올리거나 건너뛴 다음에 치웠는지 확인한다', () => {
  const out = { ...connected, stream, isIdCardOut: true } as const;
  const open = { ...out, idCard: 'missing', isIdCardOpen: true } as const;
  expect(getPhonePhase(open)).toBe('id-card');
  expect(getPhonePhase(out)).toBe('id-card-out');
  expect(getPhonePhase({ ...open, isIdCardOpen: false })).toBe('id-card-out');
  // 카메라가 꺼져 있어도 확인부터 받는다.
  expect(getPhonePhase({ ...out, stream: null })).toBe('id-card-out');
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

test('사진을 찍는 단계에서만 그 단계의 모델을 켜 둔다', () => {
  const taskOf = (
    phase: Parameters<typeof getVisionTask>[0],
    idCard: 'missing' | 'uploaded' = 'missing',
  ) => getVisionTask(phase, { idCard });

  expect(taskOf('camera')).toBe('faces');
  expect(taskOf('camera', 'uploaded')).toBeNull();
  expect(taskOf('id-card', 'uploaded')).toBe('faces');
  expect(taskOf('id-card-out')).toBe('objects');
  expect(taskOf('desk')).toBe('objects');
  expect(taskOf('placement')).toBe('objects');
  for (const phase of ['waiting', 'recording', 'sending'] as const) {
    expect(taskOf(phase)).toBeNull();
  }
});

test('신분증, 책상, 주변은 들고 비추고, 배치부터는 세워 두고 자기 모습을 찍는다', () => {
  expect(
    (['id-card', 'desk', 'surroundings'] as const).map(getCameraUse),
  ).toEqual(['around', 'around', 'around']);
  expect(
    (['placement', 'waiting', 'recording'] as const).map(getCameraUse),
  ).toEqual(['self', 'self', 'self']);
  // 카메라를 쓰지 않는 단계에서는 바꾸지 않는다.
  expect(
    (['camera', 'id-card-out', 'done'] as const).map(getCameraUse),
  ).toEqual([null, null, null]);
});
