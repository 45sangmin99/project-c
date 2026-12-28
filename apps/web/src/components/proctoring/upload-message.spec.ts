import { expect, test } from 'vitest';
import { describeUpload } from './upload-message';

test('끝난 뒤에 보내지 못한 영상이 있으면 창을 닫지 말라고 알린다', () => {
  const failed = { pendingCount: 2, isComplete: false, isRetrying: true };
  expect(describeUpload(false, failed)).toContain('창을 닫지 마세요');
  expect(describeUpload(true, failed)).toContain('다시 보내는 중');

  const sending = { pendingCount: 1, isComplete: false, isRetrying: false };
  expect(describeUpload(false, sending)).toContain('창을 닫지 마세요');
  expect(describeUpload(true, sending)).toBe('감독 녹화 중');

  const done = { pendingCount: 0, isComplete: true, isRetrying: false };
  expect(describeUpload(false, done)).toBeNull();
});
