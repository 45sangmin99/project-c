import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { takePhoto } from './take-photo';

const drawImage = vi.hoisted(() => vi.fn());

vi.mock('../identity/photo-canvas', () => ({
  createPhotoCanvas: (width: number, height: number) => ({ width, height }),
  getPen: () => ({ drawImage }),
  encodeJpeg: async ({ width, height }: { width: number; height: number }) =>
    new Blob([`${width}x${height}`]),
  discardCanvas: () => {},
}));

beforeEach(() => {
  vi.useFakeTimers();
  drawImage.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

/** 아직 첫 장면이 들어오지 않은 카메라 화면 */
function createWaitingVideo() {
  const video = Object.assign(new EventTarget(), {
    HAVE_CURRENT_DATA: 2,
    readyState: 0,
    videoWidth: 0,
    videoHeight: 0,
  });
  return {
    video: video as unknown as HTMLVideoElement,
    showFirstFrame() {
      Object.assign(video, {
        readyState: 4,
        videoWidth: 3200,
        videoHeight: 2400,
      });
      video.dispatchEvent(new Event('loadeddata'));
    },
  };
}

test('첫 장면이 들어오기 전에 누르면 기다렸다가 찍는다', async () => {
  const { video, showFirstFrame } = createWaitingVideo();
  const photo = takePhoto(video);
  await vi.advanceTimersByTimeAsync(500);
  expect(drawImage).not.toHaveBeenCalled();

  showFirstFrame();

  expect(await (await photo).text()).toBe('1600x1200');
  expect(drawImage).toHaveBeenCalledTimes(1);
});

test('장면이 끝내 들어오지 않으면 찍지 않고 실패를 알린다', async () => {
  const { video } = createWaitingVideo();
  const failure = expect(takePhoto(video)).rejects.toThrow(
    '카메라에서 화면이 들어오지 않습니다.',
  );

  await vi.advanceTimersByTimeAsync(3000);

  await failure;
  expect(drawImage).not.toHaveBeenCalled();
});
