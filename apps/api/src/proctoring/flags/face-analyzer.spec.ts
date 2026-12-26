import { Logger, NotFoundException } from '@nestjs/common';
import type { Database } from '@project-c/database';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { VisionService } from '../../vision/vision.service.js';
import type { ProctoringService } from '../proctoring.service.js';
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

test('저장소에 연결하지 못한 것은 조각의 실패로 세지 않는다', async () => {
  fetchVideo.mockRejectedValueOnce(new TypeError('연결 실패'));
  await run();
  expect(analyses).toEqual([{ status: 'postponed' }]);
  expect(logError).toHaveBeenCalledOnce();
});

test('세는 도중에 도구가 멈췄으면 조각의 실패로 세지 않는다', async () => {
  // 처음의 빈 사진은 읽었지만 조각에서 실패하고, 다시 확인하니 도구가 멈춰 있다.
  countFaces
    .mockResolvedValueOnce(0)
    .mockRejectedValueOnce(new Error('모델이 꺼졌습니다'))
    .mockRejectedValueOnce(new Error('모델이 꺼졌습니다'));
  await run();
  expect(analyses).toEqual([{ status: 'postponed' }]);
});

test('도구가 멀쩡한데 실패하면 그 조각의 실패로 센다', async () => {
  countFaces
    .mockResolvedValueOnce(0)
    .mockRejectedValueOnce(new Error('추론 실패'));
  await run();
  expect(analyses).toEqual([{ status: 'failed' }]);
});
