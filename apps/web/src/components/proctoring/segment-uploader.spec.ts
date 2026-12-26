import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { endSession, RequestError, uploadSegment } from './proctoring-api';
import { SegmentUploader, type UploadStatus } from './segment-uploader';
import {
  readEndings,
  readSegments,
  removeSegment,
  saveEnding,
  saveSegment,
  type StoredSegment,
} from './upload-store';

vi.mock('./proctoring-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./proctoring-api')>()),
  endSession: vi.fn(async () => undefined),
  uploadSegment: vi.fn(async () => undefined),
}));
vi.mock('./upload-store', () => ({
  readEndings: vi.fn(async () => []),
  readSegments: vi.fn(async () => []),
  removeEnding: vi.fn(async () => undefined),
  removeSegment: vi.fn(async () => undefined),
  saveEnding: vi.fn(async () => undefined),
  saveSegment: vi.fn(async () => undefined),
}));

const SESSION_ID = '019b5a00-0000-7000-8000-000000000000';
let status: UploadStatus;
let uploader: SegmentUploader;

function createSegment(id: string): StoredSegment {
  return {
    id,
    sessionId: SESSION_ID,
    segment: {
      id,
      channel: 'camera',
      startedAt: '2026-12-26T09:00:00.000Z',
      durationMs: 10_000,
      mimeType: 'video/webm',
      byteSize: 1,
    },
    video: new Blob(['1']),
  };
}

const sentIds = () =>
  vi.mocked(uploadSegment).mock.calls.map(([, segment]) => segment.id);

beforeEach(() => {
  vi.useFakeTimers();
  // Node에는 없는 브라우저의 전역 함수
  vi.stubGlobal('reportError', vi.fn());
  vi.stubGlobal('addEventListener', vi.fn());
  vi.stubGlobal('removeEventListener', vi.fn());
  uploader = new SegmentUploader(
    (next) => {
      status = next;
    },
    ({ segment }) => segment.channel === 'camera',
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test('실패한 조각은 서버가 받을 때까지 다시 보내고 그 뒤에 지운다', async () => {
  vi.mocked(uploadSegment)
    .mockRejectedValueOnce(new TypeError('네트워크 끊김'))
    .mockRejectedValueOnce(new RequestError(500));

  uploader.addSegment(createSegment('a'));
  await vi.advanceTimersByTimeAsync(0);
  expect(status).toMatchObject({ pendingCount: 1, isRetrying: true });
  expect(removeSegment).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(3000);
  expect(sentIds()).toEqual(['a', 'a', 'a']);
  expect(removeSegment).toHaveBeenCalledExactlyOnceWith('a');
  expect(status).toMatchObject({ pendingCount: 0, isComplete: true });
});

test('계속 실패하는 조각이 다른 조각을 막지 않는다', async () => {
  vi.mocked(uploadSegment).mockImplementation(async (_, { id }) => {
    if (id.startsWith('bad')) {
      throw new RequestError(500);
    }
  });

  for (const id of ['bad1', 'bad2', 'bad3', 'good']) {
    uploader.addSegment(createSegment(id));
  }
  await vi.advanceTimersByTimeAsync(5000);

  expect(removeSegment).toHaveBeenCalledExactlyOnceWith('good');
  expect(status.pendingCount).toBe(3);
  vi.mocked(uploadSegment).mockImplementation(async () => undefined);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(status.isComplete).toBe(true);
});

test.each([400, 404, 410])(
  '서버가 받지 않는 조각은 다시 보내지 않는다 (%i)',
  async (code) => {
    vi.mocked(uploadSegment).mockRejectedValueOnce(new RequestError(code));

    uploader.addSegment(createSegment('a'));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(sentIds()).toEqual(['a']);
    expect(status.isComplete).toBe(true);
  },
);

test.each([403, 409, 500])(
  '나중에 받을 수 있는 조각은 지우지 않는다 (%i)',
  async (code) => {
    vi.mocked(uploadSegment).mockRejectedValueOnce(new RequestError(code));

    uploader.addSegment(createSegment('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(removeSegment).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);

    expect(sentIds()).toEqual(['a', 'a']);
  },
);

test('디스크에 적은 다음에 지워 다 보낸 조각이 남지 않는다', async () => {
  let finishSaving = (): void => undefined;
  vi.mocked(saveSegment).mockReturnValueOnce(
    new Promise((resolve) => {
      finishSaving = resolve;
    }),
  );
  uploader.addSegment(createSegment('a'));
  await vi.advanceTimersByTimeAsync(0);
  expect(sentIds()).toEqual(['a']);
  expect(removeSegment).not.toHaveBeenCalled();

  finishSaving();
  await vi.advanceTimersByTimeAsync(0);
  expect(removeSegment).toHaveBeenCalledExactlyOnceWith('a');
});

test('끝난 시각을 디스크에 적었는지 알려 준다', async () => {
  const ending = {
    sessionId: SESSION_ID,
    endedAt: '2026-12-26T10:00:00.000Z',
  };
  expect(await uploader.addEnding(ending)).toBe(true);
  vi.mocked(saveEnding).mockRejectedValueOnce(new Error('저장 공간 부족'));
  expect(await uploader.addEnding(ending)).toBe(false);
});

test('다른 화면이 저장한 영상은 이어서 보내지 않는다', async () => {
  const other = createSegment('b');
  vi.mocked(readSegments).mockResolvedValueOnce([
    createSegment('a'),
    { ...other, segment: { ...other.segment, channel: 'phone' } },
  ]);

  await uploader.resume();
  await vi.advanceTimersByTimeAsync(0);

  expect(sentIds()).toEqual(['a']);
  expect(status.isComplete).toBe(true);
});

test('새로고침 전에 보내지 못한 영상과 끝낸 시각을 이어서 보낸다', async () => {
  const endedAt = '2026-12-26T10:00:00.000Z';
  vi.mocked(readSegments).mockResolvedValueOnce([createSegment('a')]);
  vi.mocked(readEndings).mockResolvedValueOnce([
    { sessionId: SESSION_ID, endedAt },
  ]);

  await uploader.resume();
  await vi.advanceTimersByTimeAsync(0);

  expect(sentIds()).toEqual(['a']);
  expect(endSession).toHaveBeenCalledExactlyOnceWith(SESSION_ID, { endedAt });
  expect(status.isComplete).toBe(true);
});
