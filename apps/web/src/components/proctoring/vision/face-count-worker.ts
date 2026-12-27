import { FACE_SAMPLE_MS } from '@project-c/contracts';
import { countFaces } from './face-detector';
import type { FaceCountReply } from './face-counter';
import { loadModel, runFaceDetector } from './model-runtime';

// 응시자의 컴퓨터에서 웹캠의 장면을 받아 얼굴을 세는 Worker. 화면은 face-counter.ts로 부른다. 화면의 타이머와 달리
// 응시자가 다른 창을 보는 동안에도 늦어지지 않는다.

self.addEventListener(
  'message',
  ({ data: frames }: MessageEvent<ReadableStream<VideoFrame>>) => {
    watch(frames).catch((error: unknown) => {
      reply({ success: false, message: String(error) });
    });
  },
  { once: true },
);

function reply(message: FaceCountReply): void {
  self.postMessage(message);
}

/** 카메라를 끄면 끝난다. */
async function watch(frames: ReadableStream<VideoFrame>): Promise<void> {
  await loadModel('faceDetector');
  const reader = frames.getReader();
  // 모델을 받는 동안 기다리던 오래된 장면은 버린다.
  (await reader.read()).value?.close();
  let nextTick = performance.now();
  for (;;) {
    const { value: frame } = await reader.read();
    if (!frame) {
      return;
    }
    const tick = performance.now();
    if (tick < nextTick) {
      frame.close();
      continue;
    }
    // 세는 데 걸린 시간만큼 간격이 밀리지 않게 한다.
    nextTick +=
      FACE_SAMPLE_MS * Math.ceil((tick - nextTick + 1) / FACE_SAMPLE_MS);
    const takenAt = Date.now();
    try {
      const { outputs } = await runFaceDetector({
        image: frame,
        width: frame.displayWidth,
        height: frame.displayHeight,
      });
      reply({ success: true, sample: { takenAt, count: countFaces(outputs) } });
    } finally {
      frame.close();
    }
  }
}
