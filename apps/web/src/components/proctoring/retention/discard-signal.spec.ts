import { expect, test, vi } from 'vitest';
import { announceDiscard, onDiscard } from './discard-signal';

test('폐기를 알리면 듣는 칸이 모두 받고, 그만 들으면 받지 않는다', async () => {
  const photos = vi.fn();
  const record = vi.fn();
  const stopPhotos = onDiscard(photos);
  const stopRecord = onDiscard(record);

  announceDiscard();
  await vi.waitFor(() => expect(record).toHaveBeenCalledOnce());
  expect(photos).toHaveBeenCalledOnce();

  stopPhotos();
  announceDiscard();
  await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(2));
  expect(photos).toHaveBeenCalledOnce();
  stopRecord();
});
