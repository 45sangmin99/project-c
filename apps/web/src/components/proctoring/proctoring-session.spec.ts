import type { CreateProctoringSession } from '@project-c/contracts';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RecordedVideo } from './channel-recorder';
import {
  cancelPreparation,
  createSession,
  deleteSession,
  findPhoneStatus,
  findSession,
  RequestError,
  sendComputerHeartbeat,
  startSession,
  endSession,
} from './proctoring-api';
import { connectCamera, connectScreen, stopStream } from './media-connection';
import { saveEnding, saveEvent, saveSegment } from './upload-store';
import { findOwnFacePhoto } from './identity/photo-api';
import type { FaceSample } from './vision/face-counter';

vi.mock('react', () => ({
  useSyncExternalStore: (_: unknown, getState: () => unknown) => getState(),
}));
vi.mock('./proctoring-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./proctoring-api')>()),
  createSession: vi.fn(),
  cancelPreparation: vi.fn(async () => undefined),
  deleteSession: vi.fn(async () => undefined),
  findPhoneStatus: vi.fn(),
  findSession: vi.fn(),
  startSession: vi.fn(),
  endSession: vi.fn(async () => undefined),
  sendComputerHeartbeat: vi.fn(async () => ({ status: 'active', live: null })),
  sendEvent: vi.fn(async () => undefined),
  uploadSegment: vi.fn(async () => undefined),
}));
interface FakeRecorder {
  isStopped: boolean;
  /** 녹화기가 마지막 조각을 넘기는 것과 같다. */
  readonly record: () => void;
}
const recorders = vi.hoisted((): FakeRecorder[] => []);
vi.mock('./channel-recorder', () => ({
  ChannelRecorder: class {
    isStopped = false;
    constructor(
      private readonly options: {
        onRecorded: (recorded: RecordedVideo) => void;
      },
    ) {
      recorders.push(this);
    }
    record = () =>
      this.options.onRecorded({
        video: new Blob(['영상'], { type: 'video/webm' }),
        startedAt: new Date(),
        durationMs: 1000,
      });
    stop = async () => {
      this.isStopped = true;
      this.record();
    };
  },
}));
const counters = vi.hoisted(
  (): {
    isClosed: boolean;
    photo: Blob | null;
    readonly sample: (sample: FaceSample) => void;
  }[] => [],
);
vi.mock('./identity/photo-api', () => ({
  findOwnFacePhoto: vi.fn(async () => null),
}));
vi.mock('./vision/face-counter', () => ({
  FaceCounter: class {
    isClosed = false;
    constructor(
      _: unknown,
      readonly sample: (sample: FaceSample) => void,
    ) {
      counters.push(this);
    }
    photo: Blob | null = null;
    getCounts = () => [1];
    getSimilarity = () => 0.5;
    getYaws = () => [10];
    compareWith(photo: Blob): void {
      this.photo = photo;
    }
    close(): void {
      this.isClosed = true;
    }
  },
}));
vi.mock('./upload-store', () => ({
  readEndings: async () => [],
  readEvents: async () => [],
  readSegments: async () => [],
  removeEnding: async () => undefined,
  removeEvent: async () => undefined,
  removeSegment: async () => undefined,
  saveEnding: vi.fn(async () => undefined),
  saveEvent: vi.fn(async () => undefined),
  saveSegment: vi.fn(async () => undefined),
}));
vi.mock('./media-connection', () => ({
  connectCamera: vi.fn(),
  connectScreen: vi.fn(),
  stopStream: vi.fn(),
}));

const PREPARED_KEY = 'project-c:proctoring:prepared';
const FIRST_ID = '019b5a00-0000-7000-8000-000000000001';
const SECOND_ID = '019b5a00-0000-7000-8000-000000000002';
const exam: CreateProctoringSession = {
  mode: 'exam',
  problemId: '1003',
  inviteToken: '1-c',
};
const practice: CreateProctoringSession = {
  mode: 'practice',
  problemId: '1003',
  inviteToken: null,
};
const ONE_MONITOR = { allowsExtraMonitor: false };
const createResponse = (id: string) => ({
  id,
  mode: 'exam' as const,
  startedAt: null,
  endedAt: null,
  serverTime: '2026-12-26T09:00:00.000Z',
});

/** 새로고침한 것처럼 모듈의 상태를 처음으로 되돌린다. sessionStorage는 남는다. */
function reload(): Promise<typeof import('./proctoring-session')> {
  vi.resetModules();
  return import('./proctoring-session');
}

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  vi.mocked(endSession).mockResolvedValue(undefined);
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.mocked(createSession)
    .mockResolvedValueOnce(createResponse(FIRST_ID))
    .mockResolvedValueOnce(createResponse(SECOND_ID));
  vi.mocked(findSession).mockImplementation(async (id) => createResponse(id));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.mocked(createSession).mockReset();
  recorders.length = 0;
  counters.length = 0;
});

test('동시에 여러 번 준비해도 감독을 하나만 만든다', async () => {
  const proctoring = await reload();

  await Promise.all([
    proctoring.prepareProctoring(exam),
    proctoring.prepareProctoring(exam),
  ]);

  expect(createSession).toHaveBeenCalledOnce();
  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
});

test('준비 화면을 새로고침해도 같은 감독을 이어 쓴다', async () => {
  await (await reload()).prepareProctoring(exam);

  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);

  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
  expect(createSession).toHaveBeenCalledOnce();
});

test('준비하던 감독이 지워졌거나 다른 문제면 새로 만든다', async () => {
  await (await reload()).prepareProctoring(exam);
  vi.mocked(findSession).mockRejectedValueOnce(new RequestError(404));
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  expect(proctoring.useProctoring().prepared?.id).toBe(SECOND_ID);
  expect(cancelPreparation).not.toHaveBeenCalled();

  vi.mocked(createSession).mockResolvedValueOnce(createResponse(FIRST_ID));
  await proctoring.prepareProctoring({ ...exam, problemId: '1005' });
  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
  expect(cancelPreparation).toHaveBeenCalledExactlyOnceWith(SECOND_ID);
});

test('준비한 감독을 시작하고, 지워졌으면 다시 준비하게 한다', async () => {
  const proctoring = await reload();
  await expect(proctoring.startProctoring(exam, ONE_MONITOR)).rejects.toThrow();
  await proctoring.prepareProctoring(exam);
  vi.mocked(startSession).mockRejectedValueOnce(new RequestError(404));
  await expect(proctoring.startProctoring(exam, ONE_MONITOR)).rejects.toThrow();
  expect(proctoring.useProctoring().prepared).toBeNull();

  await proctoring.prepareProctoring(exam);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(SECOND_ID));
  await proctoring.startProctoring(exam, ONE_MONITOR);

  const { active, prepared } = proctoring.useProctoring();
  expect(active?.id).toBe(SECOND_ID);
  expect(prepared).toBeNull();
  expect(sessionStorage.getItem(PREPARED_KEY)).toBeNull();
});

test('이 컴퓨터의 네트워크가 끊긴 것을 휴대폰이 끊긴 것으로 보지 않는다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  vi.mocked(findPhoneStatus)
    .mockResolvedValueOnce('active')
    .mockRejectedValueOnce(new TypeError('네트워크 끊김'))
    .mockResolvedValue('lost');

  const stop = proctoring.watchPhone(FIRST_ID);
  await vi.advanceTimersByTimeAsync(0);
  expect(proctoring.useProctoring().phone).toBe('active');
  await vi.advanceTimersByTimeAsync(2000);
  expect(findPhoneStatus).toHaveBeenCalledTimes(2);
  expect(proctoring.useProctoring().phone).toBe('active');
  await vi.advanceTimersByTimeAsync(2000);
  expect(proctoring.useProctoring().phone).toBe('lost');

  stop();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(findPhoneStatus).toHaveBeenCalledTimes(3);
  expect(proctoring.useProctoring().phone).toBeNull();
});

test('준비 화면을 나가면 감독을 취소하고, 뒤늦게 켜진 카메라도 끈다', async () => {
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  const stream = {
    getTracks: () => [],
    getVideoTracks: () => [{}],
    getAudioTracks: () => [],
  } as unknown as MediaStream;
  let allow = (): void => undefined;
  vi.mocked(connectCamera).mockReturnValueOnce(
    new Promise((resolve) => {
      allow = () => resolve({ success: true, stream });
    }),
  );
  const connecting = proctoring.connectChannel('camera');

  proctoring.leavePreparation();
  allow();
  await connecting;

  expect(stopStream).toHaveBeenCalledExactlyOnceWith(stream);
  expect(proctoring.useProctoring().streams.camera).toBeNull();
  expect(cancelPreparation).toHaveBeenCalledExactlyOnceWith(FIRST_ID);
  expect(sessionStorage.getItem(PREPARED_KEY)).toBeNull();
});

test('이미 시작한 감독이라 취소하지 못하면 잊지 않고 이어 간다', async () => {
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  vi.mocked(cancelPreparation).mockRejectedValueOnce(new RequestError(409));

  proctoring.leavePreparation();
  await proctoring.prepareProctoring(exam);

  expect(proctoring.useProctoring().prepared?.id).toBe(FIRST_ID);
  expect(createSession).toHaveBeenCalledOnce();
});

test('끝낼 때 디스크에 적기 전에 새로고침해도 같은 시각으로 마저 끝낸다', async () => {
  // 다시 보내려고 기다리는 타이머가 테스트가 끝난 뒤에 돌지 않게 한다.
  vi.useFakeTimers();
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(FIRST_ID));
  await proctoring.startProctoring(exam, ONE_MONITOR);
  vi.mocked(endSession).mockRejectedValue(new TypeError('네트워크 끊김'));
  // 디스크에 적는 일이 끝나지 않은 채 새로고침한다.
  vi.mocked(saveEnding).mockReturnValueOnce(new Promise(() => undefined));
  proctoring.finishProctoring().catch(reportError);
  await vi.waitFor(() => expect(saveEnding).toHaveBeenCalledOnce());
  const [first] = vi.mocked(saveEnding).mock.calls[0];

  const reloaded = await reload();
  reloaded.resumeProctoring();
  await vi.waitFor(() => expect(saveEnding).toHaveBeenCalledTimes(2));

  expect(vi.mocked(saveEnding).mock.lastCall).toEqual([first]);
  expect(reloaded.useProctoring().active).toBeNull();
});

/** 두 영상을 연결하고 감독을 시작한다. */
async function startRecording(options = ONE_MONITOR) {
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  await connectAll(proctoring);
  vi.mocked(startSession).mockResolvedValueOnce({
    ...createResponse(FIRST_ID),
    serverTime: new Date().toISOString(),
  });
  await proctoring.startProctoring(exam, options);
  return proctoring;
}

type Proctoring = Awaited<ReturnType<typeof reload>>;

/** 화면 공유가 끊긴 것처럼 만들 때 부를 함수를 돌려준다. */
async function connectAll(proctoring: Proctoring): Promise<() => void> {
  const track = Object.assign(new EventTarget(), { kind: 'video' });
  const screen = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  const camera = {
    getTracks: () => [],
    getVideoTracks: () => [{}],
    getAudioTracks: () => [],
  } as unknown as MediaStream;
  vi.mocked(connectScreen).mockResolvedValueOnce({
    success: true,
    stream: screen,
  });
  vi.mocked(connectCamera).mockResolvedValueOnce({
    success: true,
    stream: camera,
  });
  await proctoring.connectChannel('screen');
  await proctoring.connectChannel('camera');
  return () => track.dispatchEvent(new Event('ended'));
}

const track = (
  proctoring: Proctoring,
  isFocused: boolean,
  isFullscreen = false,
) =>
  proctoring.trackEvents({ isFocused, hasExtraMonitor: false, isFullscreen });

/** 저장한 사건을 [ID, 걸린 시간]으로 줄인다. 이어지고 있으면 null이다. */
const savedEvents = () =>
  vi
    .mocked(saveEvent)
    .mock.calls.map(([{ event }]) => [
      event.id,
      event.endedAt && Date.parse(event.endedAt) - Date.parse(event.startedAt),
    ]);

test('벗어난 때 바로 적고, 돌아오면 같은 사건에 끝을 적고 알린다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  track(proctoring, true);
  expect(saveEvent).not.toHaveBeenCalled();

  track(proctoring, false);
  track(proctoring, false);
  expect(savedEvents()).toEqual([[expect.any(String), null]]);
  await vi.advanceTimersByTimeAsync(3001);
  expect(proctoring.useProctoring().notices).toEqual([]);
  track(proctoring, true);

  const [[id], ended] = savedEvents();
  expect(ended).toEqual([id, 3001]);
  expect(proctoring.useProctoring().notices).toMatchObject([
    { id: 'window-left' },
  ]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(proctoring.useProctoring().notices).toEqual([]);
});

test('벗어난 채로 새로고침해도 처음 벗어난 사건을 끝맺는다', async () => {
  vi.useFakeTimers();
  track(await startRecording(), false);
  await vi.advanceTimersByTimeAsync(5000);

  const reloaded = await reload();
  reloaded.resumeProctoring();
  track(reloaded, false);

  const [[id], ended] = savedEvents();
  expect(savedEvents()).toHaveLength(2);
  expect(ended).toEqual([id, 5000]);
});

test('녹화가 끊겨 화면을 가린 동안은 벗어난 것으로 보지 않는다', async () => {
  vi.useFakeTimers();
  await startRecording();
  const proctoring = await reload();
  proctoring.resumeProctoring();
  // 다시 연결하느라 브라우저의 창으로 초점이 옮겨 갔다.
  track(proctoring, false);
  expect(saveEvent).not.toHaveBeenCalled();
  const stopSharing = await connectAll(proctoring);
  track(proctoring, true);

  // 벗어난 사이에 공유가 끊기면 그때까지만 센다.
  track(proctoring, false);
  await vi.advanceTimersByTimeAsync(4000);
  stopSharing();
  track(proctoring, false);
  await vi.advanceTimersByTimeAsync(60_000);
  track(proctoring, true);
  expect(savedEvents().map(([, durationMs]) => durationMs)).toEqual([
    null,
    4000,
  ]);
});

test('시험에서 전체 화면을 풀면 돌아올 때까지 이탈로 세고, 다시 공유하느라 풀린 것은 세지 않는다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  track(proctoring, true, true);
  track(proctoring, true, false);
  await vi.advanceTimersByTimeAsync(4000);
  track(proctoring, true, false);
  track(proctoring, true, true);
  const durations = () => savedEvents().map(([, durationMs]) => durationMs);
  expect(durations()).toEqual([null, 4000]);

  // 새로고침하면 화면 공유가 끊기고 전체 화면도 풀린다.
  const reloaded = await reload();
  reloaded.resumeProctoring();
  track(reloaded, true, false);
  await connectAll(reloaded);
  track(reloaded, true, false);
  expect(durations()).toEqual([null, 4000]);
  // 전체 화면이 아니라고 화면을 가린 동안에도 다른 창으로 가면 센다.
  track(reloaded, false, false);
  expect(durations()).toEqual([null, 4000, null]);
});

test('시험에서 얼굴이 3초 동안 없으면 자리를 벗어난 것으로 보고, 돌아오거나 더 세지 못하면 푼다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  const see = (count: number) => {
    counters[0].sample({
      takenAt: Date.now(),
      count,
      similarity: null,
      yaw: null,
    });
    vi.advanceTimersByTime(1000);
    return proctoring.useProctoring().isFaceAway;
  };
  expect([1, 0, 0, 0, 0, 0, 1].map(see)).toEqual([
    false,
    false,
    false,
    false,
    true,
    true,
    false,
  ]);

  expect([0, 0, 0, 0].map(see).at(-1)).toBe(true);
  // 화면을 가려 알리므로 10초가 지나도 알림을 겹쳐 띄우지 않는다.
  expect(
    Array.from({ length: 10 }, () => 0)
      .map(see)
      .at(-1),
  ).toBe(true);
  expect(proctoring.useProctoring().notices).toEqual([]);
  vi.advanceTimersByTime(5000);
  track(proctoring, true, true);
  expect(proctoring.useProctoring().isFaceAway).toBe(false);
});

test('시험 중에는 휴대폰의 상태를 따로 묻지 않고, 상태를 알릴 때 함께 받는다', async () => {
  vi.useFakeTimers();
  vi.mocked(findPhoneStatus).mockResolvedValue('active');
  const proctoring = await startRecording();
  const stop = proctoring.watchPhone(FIRST_ID);
  vi.mocked(sendComputerHeartbeat).mockResolvedValue({
    status: 'lost',
    live: null,
  });
  await vi.advanceTimersByTimeAsync(5000);
  track(proctoring, true, true);
  await vi.advanceTimersByTimeAsync(0);

  expect(proctoring.useProctoring().phone).toBe('lost');
  expect(findPhoneStatus).not.toHaveBeenCalled();
  stop();
  vi.mocked(sendComputerHeartbeat).mockResolvedValue({
    status: 'active',
    live: null,
  });
});

test('시험 중에는 4초마다, 녹화가 끊기거나 얼굴이 사라지면 바로 상태를 알린다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  await proctoring.prepareProctoring(exam);
  const stopSharing = await connectAll(proctoring);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(FIRST_ID));
  await proctoring.startProctoring(exam, ONE_MONITOR);
  const beats = () =>
    vi.mocked(sendComputerHeartbeat).mock.calls.map(([, beat]) => beat);
  const look = (count: number) => {
    counters[0].sample({
      takenAt: Date.now(),
      count,
      similarity: null,
      yaw: null,
    });
    vi.advanceTimersByTime(1000);
  };
  const fine = { isRecording: true, isFaceAway: false };

  Array.from({ length: 8 }, () => look(1));
  expect(beats()).toEqual([fine, fine]);
  vi.mocked(sendComputerHeartbeat).mockClear();
  look(1);
  Array.from({ length: 4 }, () => look(0));
  expect(beats()).toEqual([fine, { ...fine, isFaceAway: true }]);

  vi.mocked(sendComputerHeartbeat).mockClear();
  look(1);
  stopSharing();
  track(proctoring, true, true);
  expect(beats()).toEqual([fine, { isRecording: false, isFaceAway: false }]);
});

test('끝내면 이어지던 사건도 같은 시각에 끝낸다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  proctoring.trackEvents({
    isFocused: true,
    hasExtraMonitor: true,
    isFullscreen: false,
  });
  expect(proctoring.useProctoring().notices).toMatchObject([
    { id: 'monitor-added' },
  ]);
  await vi.advanceTimersByTimeAsync(2000);

  await proctoring.finishProctoring();
  proctoring.trackEvents({
    isFocused: false,
    hasExtraMonitor: true,
    isFullscreen: false,
  });

  expect(savedEvents().map(([, durationMs]) => durationMs)).toEqual([
    null,
    2000,
  ]);
  const [ending] = vi.mocked(saveEnding).mock.lastCall ?? [];
  const [stored] = vi.mocked(saveEvent).mock.lastCall ?? [];
  expect(stored?.event.endedAt).toBe(ending?.endedAt);
});

test('모니터 여러 대를 허용한 시험은 새로고침한 뒤에도 모니터 추가로 보지 않고, 창 이탈은 그대로 센다', async () => {
  vi.useFakeTimers();
  await startRecording({ allowsExtraMonitor: true });
  const proctoring = await reload();
  proctoring.resumeProctoring();
  await connectAll(proctoring);
  const look = (isFocused: boolean) =>
    proctoring.trackEvents({
      isFocused,
      hasExtraMonitor: true,
      isFullscreen: true,
    });

  look(true);
  expect(proctoring.useProctoring()).toMatchObject({
    hasExtraMonitor: false,
    notices: [],
  });
  expect(saveEvent).not.toHaveBeenCalled();

  look(false);
  expect(vi.mocked(saveEvent).mock.lastCall?.[0].event.type).toBe(
    'window-left',
  );
});

test('새 시험을 시작하면 앞의 시험을 끝내고, 새 녹화기의 영상만 새 기록으로 보낸다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  const [oldScreen, oldCamera] = recorders;
  const next = { ...exam, problemId: '1005' };
  await proctoring.prepareProctoring(next);
  vi.mocked(startSession).mockImplementationOnce(async () => {
    // 서버의 답을 기다리는 동안에는 앞의 시험을 계속 녹화한다.
    expect(oldScreen.isStopped || oldCamera.isStopped).toBe(false);
    oldScreen.record();
    return createResponse(SECOND_ID);
  });

  await proctoring.startProctoring(next, ONE_MONITOR);

  expect(oldScreen.isStopped && oldCamera.isStopped).toBe(true);
  expect(vi.mocked(saveEnding).mock.calls).toMatchObject([
    [{ sessionId: FIRST_ID }],
  ]);
  const { active, streams } = proctoring.useProctoring();
  expect(active?.id).toBe(SECOND_ID);
  // 준비하며 연결한 화면과 웹캠을 이어 쓴다.
  expect(streams.screen && streams.camera).toBeTruthy();
  expect(recorders).toHaveLength(4);
  recorders.slice(2).forEach(({ record }) => record());
  const savedIds = vi
    .mocked(saveSegment)
    .mock.calls.map(([{ sessionId }]) => sessionId);
  expect(savedIds).toEqual([
    FIRST_ID,
    FIRST_ID,
    FIRST_ID,
    SECOND_ID,
    SECOND_ID,
  ]);

  // 새로고침하면 앞의 시험이 아니라 새 시험으로 이어진다.
  const reloaded = await reload();
  reloaded.resumeProctoring();
  expect(reloaded.useProctoring().active?.id).toBe(SECOND_ID);
});

test('새 시험을 시작하지 못하면 앞의 시험을 끝내지 않고 계속 녹화한다', async () => {
  vi.useFakeTimers();
  const proctoring = await startRecording();
  const next = { ...exam, problemId: '1005' };
  await proctoring.prepareProctoring(next);
  vi.mocked(startSession).mockRejectedValueOnce(new RequestError(409));

  await expect(proctoring.startProctoring(next, ONE_MONITOR)).rejects.toThrow();

  const { active, prepared } = proctoring.useProctoring();
  expect(active?.id).toBe(FIRST_ID);
  expect(prepared?.id).toBe(SECOND_ID);
  expect(saveEnding).not.toHaveBeenCalled();
  expect(recorders.map(({ isStopped }) => isStopped)).toEqual([false, false]);
});

test('연습은 알리기만 하고, 녹화하거나 서버에 보내거나 디스크에 적지 않는다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  await connectAll(proctoring);
  await proctoring.startPractice('1003', ONE_MONITOR);
  expect(proctoring.useProctoring().active).toMatchObject({
    mode: 'practice',
    problemId: '1003',
  });

  track(proctoring, false);
  await vi.advanceTimersByTimeAsync(4000);
  track(proctoring, true);
  for (let second = 0; second <= 10; second++) {
    counters[0].sample({
      takenAt: Date.now(),
      count: 0,
      similarity: null,
      yaw: null,
    });
    vi.advanceTimersByTime(1000);
  }
  expect(proctoring.useProctoring().notices.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['no-face']),
  );

  // 새로고침해도 이어 가고, 끝내면 카메라를 끄고 아무것도 남기지 않는다.
  const reloaded = await reload();
  reloaded.resumeProctoring();
  expect(reloaded.useProctoring().active?.mode).toBe('practice');
  await proctoring.finishProctoring();

  expect(proctoring.useProctoring().active).toBeNull();
  expect(proctoring.useProctoring().streams.camera).toBeNull();
  expect(sessionStorage.getItem('project-c:proctoring')).toBeNull();
  expect(recorders).toEqual([]);
  for (const request of [
    createSession,
    startSession,
    endSession,
    findOwnFacePhoto,
    saveEvent,
    saveSegment,
    saveEnding,
    sendComputerHeartbeat,
  ]) {
    expect(request).not.toHaveBeenCalled();
  }
});

test('휴대폰까지 연결한 연습도 저장하지 않고, 얼굴 사진은 이 탭에서만 비교하고, 끝나면 서버의 감독을 지운다', async () => {
  const proctoring = await reload();
  await proctoring.prepareProctoring(practice);
  await connectAll(proctoring);
  const face = new Blob(['얼굴']);
  proctoring.keepPracticeFace(face);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(FIRST_ID));
  await proctoring.startProctoring(practice, ONE_MONITOR);

  expect(proctoring.useProctoring().active).toMatchObject({
    id: FIRST_ID,
    mode: 'practice',
    hasPhone: true,
  });
  expect(counters[0].photo).toBe(face);
  track(proctoring, false);
  track(proctoring, true);
  await proctoring.finishProctoring();

  expect(deleteSession).toHaveBeenCalledExactlyOnceWith(FIRST_ID);
  expect(recorders).toEqual([]);
  for (const request of [
    endSession,
    findOwnFacePhoto,
    saveEvent,
    saveSegment,
    saveEnding,
    sendComputerHeartbeat,
  ]) {
    expect(request).not.toHaveBeenCalled();
  }
});

test('연습에서 휴대폰을 빼면 서버의 감독만 지우고 연결한 화면과 웹캠은 이어 쓴다', async () => {
  const proctoring = await reload();
  await proctoring.prepareProctoring(practice);
  await connectAll(proctoring);

  proctoring.cancelPhone();
  await vi.waitFor(() =>
    expect(cancelPreparation).toHaveBeenCalledExactlyOnceWith(FIRST_ID),
  );

  const { prepared, streams } = proctoring.useProctoring();
  expect(prepared).toBeNull();
  expect(streams.screen && streams.camera).toBeTruthy();
});

test('연습하다가 시험을 시작하면 시험만 녹화한다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  await connectAll(proctoring);
  await proctoring.startPractice('1003', ONE_MONITOR);
  await proctoring.prepareProctoring(exam);
  vi.mocked(startSession).mockResolvedValueOnce(createResponse(FIRST_ID));

  await proctoring.startProctoring(exam, ONE_MONITOR);

  expect(proctoring.useProctoring().active).toMatchObject({
    id: FIRST_ID,
    mode: 'exam',
  });
  expect(recorders).toHaveLength(2);
  expect(saveEnding).not.toHaveBeenCalled();
});

test('웹캠이 연결된 동안 센 얼굴 수를 웹캠 조각에만 넣고, 끝내면 그만 센다', async () => {
  const proctoring = await startRecording();
  recorders.forEach(({ record }) => record());
  const read = () =>
    vi
      .mocked(saveSegment)
      .mock.calls.map(([{ segment }]) => [
        segment.channel,
        segment.faceCounts,
        segment.faceSimilarity,
        segment.headYaws,
      ]);
  expect(read()).toEqual([
    ['screen', null, null, null],
    ['camera', [1], 0.5, [10]],
  ]);

  await proctoring.finishProctoring();

  // 카메라를 끄며 넘긴 마지막 조각에도 들어 있다.
  expect(read().slice(2)).toEqual([
    ['screen', null, null, null],
    ['camera', [1], 0.5, [10]],
  ]);
  expect(counters).toHaveLength(1);
  expect(counters[0].isClosed).toBe(true);
});

test('연습하는 동안 얼굴이 10초 넘게 없으면 바로 알리고, 준비할 때는 알리지 않는다', async () => {
  vi.useFakeTimers();
  const proctoring = await reload();
  await connectAll(proctoring);
  const leave = () => {
    for (let second = 0; second <= 10; second++) {
      counters[0].sample({
        takenAt: Date.now(),
        count: 0,
        similarity: null,
        yaw: null,
      });
      vi.advanceTimersByTime(1000);
    }
  };
  const readNotices = () =>
    proctoring.useProctoring().notices.map(({ id }) => id);
  leave();
  expect(readNotices()).toEqual([]);

  await proctoring.startPractice('1003', ONE_MONITOR);
  leave();
  expect(readNotices()).toEqual(['no-face']);
  // 돌아오면 바로 지운다.
  counters[0].sample({
    takenAt: Date.now(),
    count: 1,
    similarity: null,
    yaw: null,
  });
  expect(readNotices()).toEqual([]);

  // 더 세지 못하면 조금 뒤에 지운다.
  leave();
  expect(readNotices()).toEqual(['no-face']);
  vi.advanceTimersByTime(10_000);
  expect(readNotices()).toEqual([]);
});

test('고개를 오래 돌리고 있으면 연습에서만 알리고, 시험에서는 알리지 않는다', async () => {
  vi.useFakeTimers();
  const turn = () => {
    for (let second = 0; second <= 20; second++) {
      counters.at(-1)?.sample({
        takenAt: Date.now(),
        count: 1,
        similarity: null,
        yaw: second < 12 ? 0 : 45,
      });
      vi.advanceTimersByTime(1000);
    }
  };
  const practice = await reload();
  await connectAll(practice);
  await practice.startPractice('1003', ONE_MONITOR);
  turn();
  expect(practice.useProctoring().notices.map(({ id }) => id)).toEqual([
    'head-turned',
  ]);

  const proctoring = await startRecording();
  turn();
  expect(proctoring.useProctoring().notices).toEqual([]);
});

test('시작하면 시작 전 얼굴 사진을 받아 비교하고, 받지 못했으면 다시 받는다', async () => {
  vi.useFakeTimers();
  const photo = new Blob(['얼굴']);
  vi.mocked(findOwnFacePhoto)
    .mockRejectedValueOnce(new Error('네트워크'))
    .mockResolvedValueOnce(photo);
  await startRecording();
  await vi.advanceTimersByTimeAsync(9000);
  expect(counters[0].photo).toBeNull();

  await vi.advanceTimersByTimeAsync(1000);

  expect(counters[0].photo).toBe(photo);
  expect(findOwnFacePhoto).toHaveBeenCalledWith(FIRST_ID);
});
