import type {
  PhotoKind,
  ProctoringPhotos,
  ProctoringSession,
} from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ChannelRecorder } from '../channel-recorder';
import { findPhotos } from '../identity/photo-api';
import { connectPhoneCamera, stopStream } from '../media-connection';
import {
  connectPhone,
  RequestError,
  sendPhoneHeartbeat,
} from '../proctoring-api';

vi.mock('react', () => ({
  useSyncExternalStore: (_: unknown, getState: () => unknown) => getState(),
}));
vi.mock('../proctoring-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../proctoring-api')>()),
  connectPhone: vi.fn(),
  sendPhoneHeartbeat: vi.fn(),
}));
vi.mock('../identity/photo-api', () => ({ findPhotos: vi.fn() }));
vi.mock('../channel-recorder', () => ({ ChannelRecorder: vi.fn() }));
vi.mock('../media-connection', () => ({
  canRecordOnPhone: () => true,
  connectPhoneCamera: vi.fn(),
  stopStream: vi.fn(),
}));
vi.mock('../upload-store', () => ({
  readEndings: async () => [],
  readSegments: async () => [],
  saveSegment: async () => undefined,
}));
vi.mock('./screen-wake-lock', () => ({
  keepScreenOn: async () => true,
  letScreenTurnOff: async () => undefined,
}));

const LINK_KEY = 'project-c:proctoring:phone';
const SECOND_PHOTO_ID = '019b5a00-0000-7000-8000-000000000002';

class FakeTrack extends EventTarget {
  readyState = 'live';
  muted = false;
}

class FakePage extends EventTarget {
  visibilityState = 'visible';
}

let track: FakeTrack;
let page: FakePage;
let browser: EventTarget;
let storage: Map<string, string>;
let session: ProctoringSession;
let hasIdCard: boolean;
/** 신분증 말고 서버에 있는 사진 */
let uploaded: ProctoringPhotos['photos'];
let placementShotId: string | null;
const stopRecorder = vi.fn(async () => undefined);

const lastBeat = () => vi.mocked(sendPhoneHeartbeat).mock.lastCall?.[1];

/** 화면을 새로 연 것처럼 모듈의 상태를 처음으로 되돌린다. */
async function openPage(hash: string) {
  vi.stubGlobal('location', { hash, pathname: '/phone' });
  vi.resetModules();
  const phone = await import('./phone-session');
  phone.openPhone();
  await vi.advanceTimersByTimeAsync(0);
  return phone;
}

function createPhoto(
  kind: PhotoKind,
  isAccepted: boolean,
  id = `019b5a00-0000-7000-8000-${kind}`,
): ProctoringPhotos['photos'][number] {
  const createdAt = '2026-12-26T09:00:00.000Z';
  return {
    id,
    kind,
    createdAt,
    acceptedAt: isAccepted ? createdAt : null,
    check: null,
    faceMatch: null,
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  track = new FakeTrack();
  page = new FakePage();
  browser = new EventTarget();
  storage = new Map();
  session = {
    id: '019b5a00-0000-7000-8000-000000000000',
    mode: 'exam',
    startedAt: null,
    endedAt: null,
    serverTime: '2026-12-26T09:00:00.000Z',
  };
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('document', page);
  vi.stubGlobal('history', { replaceState: vi.fn() });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.stubGlobal('addEventListener', browser.addEventListener.bind(browser));
  vi.stubGlobal(
    'removeEventListener',
    browser.removeEventListener.bind(browser),
  );
  vi.mocked(connectPhone).mockImplementation(async () => session);
  vi.mocked(sendPhoneHeartbeat).mockImplementation(async () => ({
    ...session,
    placementShotId,
    live: null,
  }));
  hasIdCard = true;
  uploaded = [
    createPhoto('desk', true),
    createPhoto('surroundings', true),
    createPhoto('placement', true),
  ];
  placementShotId = null;
  vi.mocked(findPhotos).mockImplementation(async () => ({
    sessionId: session.id,
    files: { status: 'kept', expiresAt: session.serverTime },
    photos: hasIdCard ? [createPhoto('id-card', false), ...uploaded] : uploaded,
    deskClearedAt: session.serverTime,
  }));
  vi.mocked(connectPhoneCamera).mockImplementation(async () => {
    track = new FakeTrack();
    return {
      success: true,
      stream: { getVideoTracks: () => [track] } as unknown as MediaStream,
    };
  });
  vi.mocked(ChannelRecorder).mockImplementation(function () {
    return { stop: stopRecorder } as unknown as ChannelRecorder;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function openRecordingPage() {
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(1000);
  expect(ChannelRecorder).toHaveBeenCalledOnce();
  return phone;
}

test('주소의 토큰을 지우고 한 번만 쓴다', async () => {
  const phone = await openPage('#token');
  phone.openPhone();
  await vi.advanceTimersByTimeAsync(0);

  expect(connectPhone).toHaveBeenCalledExactlyOnceWith('token');
  expect(history.replaceState).toHaveBeenCalledWith(null, '', '/phone');
  expect(phone.usePhone().link).toBe('connected');
});

test('응시자가 시작하면 녹화하고, 끝나면 마지막 조각까지 넘긴 뒤 마친다', async () => {
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  await vi.advanceTimersByTimeAsync(5000);
  expect(ChannelRecorder).not.toHaveBeenCalled();
  expect(lastBeat()).toEqual({ isActive: true });

  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(1000);
  expect(ChannelRecorder).toHaveBeenCalledOnce();

  let handOver = (): void => undefined;
  stopRecorder.mockReturnValueOnce(
    new Promise<undefined>((resolve) => {
      handOver = () => resolve(undefined);
    }),
  );
  session = { ...session, endedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(4000);
  expect(stopRecorder).toHaveBeenCalledOnce();
  expect(phone.usePhone().isFinished).toBe(false);
  handOver();
  await vi.advanceTimersByTimeAsync(0);

  expect(phone.usePhone().isFinished).toBe(true);
  expect(lastBeat()).toEqual({ isActive: false });
  expect(storage.has(LINK_KEY)).toBe(false);
  // 마친 뒤에는 더 알리지 않는다.
  const count = vi.mocked(sendPhoneHeartbeat).mock.calls.length;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(sendPhoneHeartbeat).toHaveBeenCalledTimes(count);
});

test('전화를 받아 카메라가 멈추면 녹화를 끊고, 돌아오면 다시 녹화한다', async () => {
  await openRecordingPage();

  track.muted = true;
  track.dispatchEvent(new Event('mute'));
  await vi.advanceTimersByTimeAsync(0);
  expect(stopRecorder).toHaveBeenCalledOnce();
  expect(lastBeat()).toEqual({ isActive: false });

  track.muted = false;
  track.dispatchEvent(new Event('unmute'));
  await vi.advanceTimersByTimeAsync(0);
  expect(ChannelRecorder).toHaveBeenCalledTimes(2);
  expect(lastBeat()).toEqual({ isActive: true });
});

test('다른 앱으로 넘어갔다 돌아왔을 때 카메라가 꺼져 있으면 다시 연다', async () => {
  await openRecordingPage();

  page.visibilityState = 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
  track.readyState = 'ended';
  track.dispatchEvent(new Event('ended'));
  await vi.advanceTimersByTimeAsync(30_000);
  expect(stopRecorder).toHaveBeenCalledOnce();
  expect(connectPhoneCamera).toHaveBeenCalledOnce();

  page.visibilityState = 'visible';
  page.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(1000);
  expect(connectPhoneCamera).toHaveBeenCalledTimes(2);
  expect(ChannelRecorder).toHaveBeenCalledTimes(2);
});

test('네트워크가 끊겨도 계속 녹화한다', async () => {
  const phone = await openRecordingPage();

  vi.mocked(sendPhoneHeartbeat).mockRejectedValue(new TypeError('끊김'));
  await vi.advanceTimersByTimeAsync(20_000);

  expect(phone.usePhone().isOnline).toBe(false);
  expect(stopRecorder).not.toHaveBeenCalled();
});

test('감독이 지워지면 촬영을 멈춘다', async () => {
  const phone = await openRecordingPage();

  vi.mocked(sendPhoneHeartbeat).mockRejectedValue(new RequestError(404));
  await vi.advanceTimersByTimeAsync(4000);

  expect(phone.usePhone()).toMatchObject({ link: 'revoked', stream: null });
  expect(stopRecorder).toHaveBeenCalledOnce();
  expect(storage.has(LINK_KEY)).toBe(false);
});

test('다른 휴대폰으로 바꾸면 촬영을 멈추고, 찍던 조각까지 넘긴다', async () => {
  const phone = await openRecordingPage();
  let handOver = (): void => undefined;
  stopRecorder.mockReturnValueOnce(
    new Promise<undefined>((resolve) => {
      handOver = () => resolve(undefined);
    }),
  );

  vi.mocked(sendPhoneHeartbeat).mockRejectedValue(new RequestError(403));
  await vi.advanceTimersByTimeAsync(4000);

  expect(phone.usePhone()).toMatchObject({
    link: 'replaced',
    stream: null,
    isFinished: false,
  });
  handOver();
  await vi.advanceTimersByTimeAsync(0);
  expect(phone.usePhone().isFinished).toBe(true);
});

test('브라우저가 영상을 만들지 못하면 알리고, 카메라를 다시 켜면 또 녹화한다', async () => {
  const phone = await openRecordingPage();

  vi.mocked(ChannelRecorder).mock.lastCall?.[0].onFailed();
  await vi.advanceTimersByTimeAsync(0);
  expect(phone.usePhone().hasRecorderFailed).toBe(true);
  expect(lastBeat()).toEqual({ isActive: false });
  expect(ChannelRecorder).toHaveBeenCalledOnce();

  await phone.turnOnCamera();
  expect(phone.usePhone().hasRecorderFailed).toBe(false);
  expect(ChannelRecorder).toHaveBeenCalledTimes(2);
});

test('새로고침하면 QR 코드 없이 이어 가고 카메라를 바로 켠다', async () => {
  storage.set(
    LINK_KEY,
    JSON.stringify({ sessionId: session.id, connectedAt: 1 }),
  );
  session = { ...session, startedAt: session.serverTime };

  await openPage('');
  await vi.advanceTimersByTimeAsync(0);

  expect(connectPhone).not.toHaveBeenCalled();
  expect(connectPhoneCamera).toHaveBeenCalledOnce();
  expect(ChannelRecorder).toHaveBeenCalledOnce();
});

test('이미 쓴 코드면 새 코드를 찍게 하고, 네트워크 문제면 같은 코드로 다시 해 본다', async () => {
  vi.mocked(connectPhone).mockRejectedValueOnce(new RequestError(404));
  expect((await openPage('#used')).usePhone().link).toBe('no-code');

  vi.mocked(connectPhone).mockRejectedValueOnce(new TypeError('끊김'));
  const phone = await openPage('#token');
  expect(phone.usePhone().link).toBe('unreachable');
  await phone.retryConnection();
  expect(connectPhone).toHaveBeenLastCalledWith('token');
  expect(phone.usePhone().link).toBe('connected');
});

test('저장한 정보가 망가졌으면 QR 코드를 다시 찍게 한다', async () => {
  storage.set(LINK_KEY, '{망가진 값');

  expect((await openPage('')).usePhone().link).toBe('no-code');
});

test('첫 소식의 응답이 늦어도 연결할 때 잰 시차로 녹화한다', async () => {
  vi.setSystemTime(Date.parse(session.serverTime) - 5000);
  session = { ...session, startedAt: session.serverTime };
  vi.mocked(sendPhoneHeartbeat).mockReturnValue(new Promise(() => undefined));

  const phone = await openPage('#token');
  await phone.turnOnCamera();

  const getNow = vi.mocked(ChannelRecorder).mock.lastCall?.[0].getNow;
  expect(getNow?.()).toBe(Date.parse(session.serverTime));
});

test('신분증을 올린 적이 없을 때만 찍는 화면을 연다', async () => {
  hasIdCard = false;
  const phone = await openPage('#token');
  expect(phone.usePhone()).toMatchObject({
    idCard: 'missing',
    isIdCardOpen: true,
  });
  phone.finishIdCard();
  expect(phone.usePhone()).toMatchObject({
    idCard: 'uploaded',
    isIdCardOpen: false,
  });

  hasIdCard = true;
  const reopened = await openPage('#token');
  expect(reopened.usePhone()).toMatchObject({
    idCard: 'uploaded',
    isIdCardOpen: false,
  });
});

test('올렸는지 확인하지 못하면 다음 소식 뒤에 다시 묻는다', async () => {
  const findUploaded = vi.mocked(findPhotos).getMockImplementation();
  vi.mocked(findPhotos).mockRejectedValue(new TypeError('끊김'));
  const phone = await openPage('#token');
  expect(phone.usePhone().idCard).toBe('unknown');

  if (findUploaded) {
    vi.mocked(findPhotos).mockImplementation(findUploaded);
  }
  await vi.advanceTimersByTimeAsync(1000);

  expect(phone.usePhone().idCard).toBe('uploaded');
});

test('시작한 뒤에 연결하면 신분증을 묻지 않고 바로 녹화한다', async () => {
  hasIdCard = false;
  session = { ...session, startedAt: session.serverTime };

  const phone = await openPage('#token');
  await phone.turnOnCamera();
  await vi.advanceTimersByTimeAsync(5000);

  expect(findPhotos).not.toHaveBeenCalled();
  expect(phone.usePhone().isIdCardOpen).toBe(false);
  expect(ChannelRecorder).toHaveBeenCalledOnce();
});

test('신분증을 올려도 치웠다고 누르기 전에는 촬영 중이라고 알리지 않고 녹화하지 않는다', async () => {
  hasIdCard = false;
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(lastBeat()).toEqual({ isActive: true });

  phone.takeOutIdCard();
  await vi.advanceTimersByTimeAsync(0);
  expect(lastBeat()).toEqual({ isActive: false });
  phone.finishIdCard();
  await vi.advanceTimersByTimeAsync(3000);
  // 서버는 촬영 중인 휴대폰이 없으면 기업 시험을 시작하지 않는다.
  expect(lastBeat()).toEqual({ isActive: false });

  // 그래도 시작되었으면 녹화를 미룬다.
  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(20_000);
  expect(ChannelRecorder).not.toHaveBeenCalled();
  expect(lastBeat()).toEqual({ isActive: false });

  phone.confirmIdCardPutAway();
  await vi.advanceTimersByTimeAsync(0);
  expect(ChannelRecorder).toHaveBeenCalledOnce();
  expect(lastBeat()).toEqual({ isActive: true });
  // 녹화를 시작한 뒤에는 다시 찍을 수 없다.
  phone.openIdCard();
  expect(phone.usePhone().isIdCardOpen).toBe(false);
});

test('신분증을 꺼낸 채로 새로고침해도 치웠다고 누를 때까지 녹화하지 않는다', async () => {
  hasIdCard = false;
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  phone.takeOutIdCard();
  session = { ...session, startedAt: session.serverTime };

  const reopened = await openPage('');
  await vi.advanceTimersByTimeAsync(20_000);
  expect(connectPhoneCamera).toHaveBeenCalledTimes(2);
  expect(ChannelRecorder).not.toHaveBeenCalled();

  reopened.confirmIdCardPutAway();
  expect(ChannelRecorder).toHaveBeenCalledOnce();
  // 치웠다고 한 다음에는 새로고침해도 다시 묻지 않는다.
  expect((await openPage('')).usePhone().isIdCardOut).toBe(false);
});

test('컴퓨터에서 신분증을 건너뛰고 시작하면, 꺼낸 적이 없는 휴대폰은 저절로 녹화한다', async () => {
  hasIdCard = false;
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(phone.usePhone().isIdCardOpen).toBe(true);

  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(1000);

  expect(phone.usePhone().isIdCardOpen).toBe(false);
  expect(ChannelRecorder).toHaveBeenCalledOnce();
});

test('사진 목록의 응답이 늦어도 상태를 계속 알린다', async () => {
  vi.mocked(findPhotos).mockReturnValue(new Promise(() => undefined));
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  const count = vi.mocked(sendPhoneHeartbeat).mock.calls.length;

  await vi.advanceTimersByTimeAsync(5000);

  expect(vi.mocked(sendPhoneHeartbeat).mock.calls.length).toBeGreaterThan(
    count + 3,
  );
  // 답을 기다리는 동안 다시 묻지 않는다.
  expect(findPhotos).toHaveBeenCalledOnce();
});

test('남은 단계만 열고, 확인을 마치면 다음 단계로 넘어간다', async () => {
  uploaded = [];
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: true,
    isSurroundingsOpen: true,
    isPlacementOpen: true,
  });

  // 올리기만 하고 결과를 확인하지 않으면 그대로 있는다.
  uploaded = [createPhoto('desk', false)];
  await phone.refreshPhotos();
  expect(phone.usePhone().isDeskOpen).toBe(true);
  uploaded = [createPhoto('desk', true)];
  await phone.refreshPhotos();
  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: false,
    isSurroundingsOpen: true,
    isPlacementOpen: true,
  });

  uploaded = [...uploaded, createPhoto('surroundings', true)];
  await phone.refreshPhotos();
  expect(phone.usePhone()).toMatchObject({
    isSurroundingsOpen: false,
    isPlacementOpen: true,
  });
  uploaded = [...uploaded, createPhoto('placement', true)];
  await phone.refreshPhotos();
  expect(phone.usePhone().isPlacementOpen).toBe(false);
});

test('연습에서도 모든 단계를 하고, 시작하면 촬영 중이라고 알리지만 녹화하지 않는다', async () => {
  uploaded = [];
  session = { ...session, mode: 'practice' };
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: true,
    isSurroundingsOpen: true,
    isPlacementOpen: true,
  });

  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(20_000);

  expect(lastBeat()).toEqual({ isActive: true });
  expect(ChannelRecorder).not.toHaveBeenCalled();
});

test('배치를 마친 뒤에 책상이나 신분증을 다시 찍으면 배치를 다시 보여 준다', async () => {
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(phone.usePhone().isPlacementOpen).toBe(false);

  phone.openDesk();
  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: true,
    isPlacementOpen: true,
  });
  // 전에 확인한 사진 때문에 저절로 닫히지 않는다.
  await phone.refreshPhotos();
  expect(phone.usePhone().isDeskOpen).toBe(true);
  uploaded = uploaded.map((photo) =>
    photo.kind === 'desk' ? { ...photo, id: SECOND_PHOTO_ID } : photo,
  );
  await phone.refreshPhotos();
  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: false,
    isPlacementOpen: true,
  });
});

test('컴퓨터에서 누른 촬영은 한 번만 받고, 책상을 찍는 동안에는 받지 않는다', async () => {
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  placementShotId = session.id;
  await vi.advanceTimersByTimeAsync(1000);
  expect(phone.usePhone()).toMatchObject({
    isPlacementOpen: true,
    pendingShotId: session.id,
  });
  phone.takePendingShot();
  await vi.advanceTimersByTimeAsync(3000);
  expect(phone.usePhone().pendingShotId).toBeNull();

  phone.openDesk();
  placementShotId = SECOND_PHOTO_ID;
  await vi.advanceTimersByTimeAsync(3000);
  expect(phone.usePhone().pendingShotId).toBeNull();
});

test('시작하면 열어 둔 책상과 배치 화면을 닫고 녹화한다', async () => {
  uploaded = [];
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  expect(phone.usePhone().isDeskOpen).toBe(true);

  session = { ...session, startedAt: session.serverTime };
  await vi.advanceTimersByTimeAsync(1000);

  expect(phone.usePhone()).toMatchObject({
    isDeskOpen: false,
    isPlacementOpen: false,
  });
  expect(ChannelRecorder).toHaveBeenCalledOnce();
});

const usedCameras = () =>
  vi.mocked(connectPhoneCamera).mock.calls.map(([facing]) => facing);

test('책상과 주변은 뒷면, 옆모습은 앞면 카메라로 찍고, 같은 단계에서는 다시 열지 않는다', async () => {
  uploaded = [];
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  await phone.matchCamera('desk');
  await phone.matchCamera('surroundings');
  expect(usedCameras()).toEqual(['environment']);

  await phone.matchCamera('placement');
  await phone.matchCamera('waiting');
  expect(usedCameras()).toEqual(['environment', 'user']);

  // 기다리다가 책상을 다시 찍으면 뒷면으로 돌아온다.
  await phone.matchCamera('desk');
  expect(usedCameras()).toEqual(['environment', 'user', 'environment']);
});

test('옆모습을 뒷면으로 바꿨으면 시험 중에 새로고침해도 그 카메라로 녹화한다', async () => {
  uploaded = [createPhoto('desk', true), createPhoto('surroundings', true)];
  const phone = await openPage('#token');
  await phone.turnOnCamera();
  await phone.matchCamera('placement');
  await phone.switchCamera();
  expect(phone.usePhone().facing).toBe('environment');

  session = { ...session, startedAt: session.serverTime };
  vi.mocked(connectPhoneCamera).mockClear();
  const reloaded = await openPage('');
  await reloaded.matchCamera('recording');
  expect(usedCameras()).toEqual(['environment']);

  // 새 QR 코드로 연결하면 앞의 선택을 잊는다.
  vi.mocked(connectPhoneCamera).mockClear();
  const another = await openPage('#other');
  await another.turnOnCamera();
  expect(usedCameras()).toEqual(['user']);
});

test('카메라를 켜는 사이에 단계가 바뀌면 켠 다음에 맞는 카메라로 바꾼다', async () => {
  const phone = await openPage('#token');
  const opening = phone.turnOnCamera();
  await phone.matchCamera('placement');
  await opening;

  expect(usedCameras()).toEqual(['environment', 'user']);
  expect(stopStream).toHaveBeenCalledOnce();
  expect(phone.usePhone()).toMatchObject({
    facing: 'user',
    isCameraLive: true,
  });
});
