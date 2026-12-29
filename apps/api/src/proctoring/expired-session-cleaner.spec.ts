import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { AssessmentWorkService } from '../exams/assessment-work.service.js';
import { ExpiredSessionCleaner } from './expired-session-cleaner.js';
import type { FileRetentionService } from './file-retention.service.js';
import type { ProctoringService } from './proctoring.service.js';

const HOUR_MS = 60 * 60 * 1000;

const deleteExpiredSessions = vi.fn(async () => 0);
const deleteLateSegments = vi.fn(async () => undefined);
const deleteExpired = vi.fn(async () => undefined);
const discardFiles = vi.fn(async () => 0);
const log = vi.spyOn(Logger.prototype, 'log').mockReturnValue();
const logError = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
let cleaner: ExpiredSessionCleaner;

beforeEach(() => {
  vi.useFakeTimers();
  cleaner = new ExpiredSessionCleaner(
    {
      deleteExpiredSessions,
      deleteLateSegments,
    } as unknown as ProctoringService,
    { discardFiles } as unknown as FileRetentionService,
    { deleteExpired } as unknown as AssessmentWorkService,
  );
});

afterEach(() => {
  cleaner.onApplicationShutdown();
  vi.useRealTimers();
  vi.clearAllMocks();
});

test('켤 때와 한 시간마다 영상과 사진을 폐기하고, 실패하면 다음에 다시 한다', async () => {
  discardFiles.mockRejectedValueOnce(new Error('저장소가 꺼져 있음'));
  deleteLateSegments.mockRejectedValueOnce(new Error('저장소가 꺼져 있음'));
  deleteExpiredSessions.mockResolvedValueOnce(2);
  cleaner.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(discardFiles).toHaveBeenCalledTimes(1);
  // 둘이 실패하면 둘 다 적고, 성공한 것의 개수도 적는다.
  expect(logError).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledOnce();

  await vi.advanceTimersByTimeAsync(HOUR_MS);
  expect(discardFiles).toHaveBeenCalledTimes(2);
  expect(deleteExpiredSessions).toHaveBeenCalledTimes(2);
  expect(deleteExpired).toHaveBeenCalledTimes(2);
  expect(deleteLateSegments).toHaveBeenCalledTimes(2);
  expect(logError).toHaveBeenCalledTimes(2);
});
