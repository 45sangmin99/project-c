import { GoneException, Logger, NotFoundException } from '@nestjs/common';
import type { Database } from '@project-c/database';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  InvalidImageError,
  ModelUnavailableError,
  VisionBusyError,
} from '../../vision/errors.js';
import type { VisionService } from '../../vision/vision.service.js';
import type { ProctoringService } from '../proctoring.service.js';
import { assertFilesOpen } from '../session-files.js';
import { type Analysis, takeSegments } from './analysis-queue.js';
import { FaceAnalyzer } from './face-analyzer.js';
import {
  createBlankFrame,
  extractFrames,
  UnreadableVideoError,
} from './video-frames.js';

// 가짜 시계는 이 모듈의 setTimeout을 바꾸지 못한다.
vi.mock('node:timers/promises', () => ({
  setTimeout: (
    delayMs: number,
    _: undefined,
    { signal }: { signal?: AbortSignal },
  ) =>
    new Promise<void>((resolve) => {
      setTimeout(resolve, delayMs);
      signal?.addEventListener('abort', () => resolve());
    }),
}));
vi.mock('./analysis-queue.js', () => ({ takeSegments: vi.fn() }));
vi.mock('../session-files.js', () => ({ assertFilesOpen: vi.fn() }));
vi.mock('./video-frames.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./video-frames.js')>()),
  createBlankFrame: vi.fn(),
  extractFrames: vi.fn(),
}));

const SEGMENT = {
  id: '3f0c8f5e-1c56-4c5b-9a43-1f0f6f3b2a10',
  sessionId: '019b5a00-0000-7000-8000-000000000000',
  mimeType: 'video/webm',
  durationMs: 10_000,
};

const countFaces = vi.fn<VisionService['countFaces']>();
const createVideoUrl = vi.fn<ProctoringService['createVideoUrl']>();
const fetchVideo = vi.fn<typeof fetch>();
const logError = vi.spyOn(Logger.prototype, 'error');
const log = vi.spyOn(Logger.prototype, 'log');
const logWarning = vi.spyOn(Logger.prototype, 'warn');

let analyzer: FaceAnalyzer;
let analyses: Analysis[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.stubGlobal('fetch', fetchVideo);
  for (const logger of [logError, log, logWarning]) {
    logger.mockReturnValue();
  }
  analyses = [];
  countFaces.mockResolvedValue(1);
  createVideoUrl.mockResolvedValue('http://storage/video');
  fetchVideo.mockImplementation(async () => new Response('영상'));
  vi.mocked(createBlankFrame).mockResolvedValue(Buffer.from('빈 사진'));
  vi.mocked(extractFrames).mockResolvedValue([
    Buffer.from('1'),
    Buffer.from('2'),
  ]);
  // 처음 한 번만 조각이 있다.
  vi.mocked(takeSegments).mockResolvedValue([]);
  vi.mocked(takeSegments).mockImplementationOnce(async (_, __, analyze) => {
    analyses = [await analyze(SEGMENT)];
    return analyses;
  });
  analyzer = new FaceAnalyzer(
    {} as Database,
    { createVideoUrl } as unknown as ProctoringService,
    { countFaces } as unknown as VisionService,
  );
});

afterEach(async () => {
  await analyzer.beforeApplicationShutdown();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

async function run(): Promise<void> {
  analyzer.start();
  await vi.waitFor(() => expect(analyses).toHaveLength(1));
}

test('1초마다 뽑은 사진의 얼굴 수를 순서대로 돌려준다', async () => {
  countFaces.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
  countFaces.mockResolvedValueOnce(2);
  await run();
  // 첫 번째는 도구를 확인하는 빈 사진이다.
  expect(analyses).toEqual([{ status: 'counted', faceCounts: [0, 2] }]);
});

test('ffmpeg나 모델이 없으면 조각을 꺼내지 않고 한 번만 알린다', async () => {
  vi.mocked(createBlankFrame).mockRejectedValue(new Error('ENOENT'));
  analyzer.start();
  await vi.advanceTimersByTimeAsync(20 * 60 * 1000);

  expect(vi.mocked(createBlankFrame).mock.calls.length).toBeGreaterThan(2);
  expect(takeSegments).not.toHaveBeenCalled();
  expect(logError).toHaveBeenCalledOnce();

  // 설치하면 다시 켜지 않아도 센다.
  vi.mocked(createBlankFrame).mockResolvedValue(Buffer.from('빈 사진'));
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  expect(analyses).toHaveLength(1);
  expect(log).toHaveBeenCalledOnce();
});

test('읽을 수 없는 영상은 실패로 센다', async () => {
  vi.mocked(extractFrames).mockRejectedValueOnce(
    new UnreadableVideoError('깨짐'),
  );
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});

test('영상이 지워졌으면 실패로 센다', async () => {
  createVideoUrl.mockRejectedValueOnce(new NotFoundException());
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});

test('주소를 받은 다음에 저장소의 파일만 없으면 실패로 센다', async () => {
  fetchVideo.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});

test.each([
  [
    '주소를 받기 전에',
    () => createVideoUrl.mockRejectedValueOnce(new GoneException()),
  ],
  [
    '주소를 받은 다음에',
    () => {
      fetchVideo.mockResolvedValueOnce(new Response(null, { status: 404 }));
      vi.mocked(assertFilesOpen).mockRejectedValueOnce(new GoneException());
    },
  ],
])('%s 영상을 폐기한 것은 조각의 실패로 세지 않는다', async (_, discard) => {
  discard();
  await run();
  expect(analyses).toEqual([{ status: 'discarded' }]);
  expect(logError).not.toHaveBeenCalled();
});

test('저장소에 연결하지 못한 것은 조각의 실패로 세지 않는다', async () => {
  fetchVideo.mockRejectedValueOnce(new TypeError('연결 실패'));
  await run();
  expect(analyses).toEqual([{ status: 'postponed' }]);
  expect(logError).toHaveBeenCalledOnce();
});

test.each([
  ['사진이 밀렸거나', new VisionBusyError('밀림')],
  ['모델을 쓸 수 없는', new ModelUnavailableError('꺼짐')],
])('%s 것은 조각의 실패로 세지 않는다', async (_, error) => {
  // 처음 부르는 것은 도구를 확인하는 빈 사진이다.
  countFaces.mockResolvedValueOnce(0).mockRejectedValueOnce(error);
  await run();
  expect(analyses).toEqual([{ status: 'postponed' }]);
});

test('모델이 멈추면 조각을 더 꺼내지 않고 다시 쓸 수 있을 때까지 기다린다', async () => {
  countFaces
    .mockResolvedValueOnce(0)
    .mockRejectedValue(new ModelUnavailableError('꺼짐'));
  await run();
  await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
  expect(takeSegments).toHaveBeenCalledOnce();
  expect(logError).toHaveBeenCalledOnce();

  countFaces.mockResolvedValue(1);
  await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
  expect(vi.mocked(takeSegments).mock.calls.length).toBeGreaterThan(1);
});

test('뽑은 사진이 깨졌으면 그 조각의 실패로 센다', async () => {
  countFaces
    .mockResolvedValueOnce(0)
    .mockRejectedValueOnce(new InvalidImageError('깨짐'));
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});

test('세는 도중에 ffmpeg가 없어졌으면 조각의 실패로 세지 않는다', async () => {
  vi.mocked(extractFrames).mockRejectedValueOnce(new Error('ENOENT'));
  vi.mocked(createBlankFrame)
    .mockResolvedValueOnce(Buffer.from('빈 사진'))
    .mockRejectedValueOnce(new Error('ENOENT'));
  await run();
  expect(analyses).toEqual([{ status: 'postponed' }]);
});

test('도구가 멀쩡한데 알 수 없는 이유로 실패하면 그 조각의 실패로 센다', async () => {
  countFaces
    .mockResolvedValueOnce(0)
    .mockRejectedValueOnce(new Error('알 수 없음'));
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});
