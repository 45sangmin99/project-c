import { findMimeType, MIN_VIDEO_BYTES } from '../channel-recorder';

/** 물건을 알아볼 수 있으면서, 느린 네트워크에서도 금방 올릴 수 있는 크기(10초에 약 2.5MB) */
const VIDEO_BITS_PER_SECOND = 2_000_000;

/** 정해진 시간만큼 찍은 영상을 돌려준다. 도중에 카메라가 끊기거나 signal로 그만두면 실패한다. */
export function recordClip(
  stream: MediaStream,
  durationMs: number,
  signal: AbortSignal,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const recorder = new MediaRecorder(stream, {
      mimeType: findMimeType(),
      videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
    });
    let isComplete = false;
    function stop(): void {
      clearTimeout(timer);
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }
    const timer = setTimeout(() => {
      isComplete = true;
      stop();
    }, durationMs);
    signal.addEventListener('abort', stop, { once: true });
    recorder.addEventListener('error', stop);
    recorder.addEventListener('dataavailable', ({ data: video }) => {
      signal.removeEventListener('abort', stop);
      // 카메라가 꺼지면 브라우저가 먼저 녹화를 멈춘다. 짧은 영상을 다 찍은 것으로 보지 않는다.
      if (isComplete && video.size >= MIN_VIDEO_BYTES) {
        resolve(video);
      } else {
        clearTimeout(timer);
        reject(new Error('영상을 끝까지 찍지 못했습니다.'));
      }
    });
    recorder.start();
  });
}
