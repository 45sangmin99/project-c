import { FACE_COMPARE_MS, FACE_SAMPLE_MS } from '@project-c/contracts';
import { findFaces } from './face-detector';
import type {
  FaceCountReply,
  FaceCountRequest,
  FaceSample,
} from './face-counter';
import { getSimilarity } from './face-recognizer';
import { getHeadYaw } from './head-yaw';
import {
  describeFace,
  describePhoto,
  loadModel,
  runFaceDetector,
} from './model-runtime';

// 응시자의 컴퓨터에서 웹캠의 장면을 받아 얼굴을 세고, 고개의 방향을 재고, 시작 전 얼굴 사진과 비교하는 Worker.
// 화면은 face-counter.ts로 부른다. 화면의 타이머와 달리 응시자가 다른 창을 보는 동안에도 늦어지지 않는다.
// 비교하려고 만든 얼굴의 특징은 이 Worker의 메모리에만 있다.

const REFERENCE_RETRY_MS = 10_000;

/** 시작 전 얼굴 사진의 특징. 비교할 사진을 아직 받지 못했거나 사진에 얼굴이 없으면 null이다. */
let reference: Float32Array | null = null;
let nextCompareTick = 0;

self.addEventListener('message', ({ data }: MessageEvent<FaceCountRequest>) => {
  if (data.type === 'watch') {
    watch(data.frames).catch((error: unknown) => {
      reply({ type: 'stopped', message: String(error) });
    });
  } else {
    prepareReference(data.photo);
  }
});

function reply(message: FaceCountReply): void {
  self.postMessage(message);
}

/** 세는 일을 막지 않도록 뒤에서 준비한다. 모델을 받지 못했으면 다시 해 본다. */
function prepareReference(photo: Blob): void {
  describeReference(photo)
    .then((features) => {
      reference = features;
    })
    .catch((error: unknown) => {
      reply({ type: 'compare-failed', message: String(error) });
      setTimeout(() => prepareReference(photo), REFERENCE_RETRY_MS);
    });
}

async function describeReference(photo: Blob): Promise<Float32Array | null> {
  await loadModel('faceRecognizer');
  const image = await createImageBitmap(photo);
  try {
    return await describePhoto(image);
  } finally {
    image.close();
  }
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
    nextTick = getNextTick(nextTick, tick, FACE_SAMPLE_MS);
    const takenAt = Date.now();
    try {
      reply({
        type: 'sample',
        sample: { takenAt, ...(await check(frame, tick)) },
      });
    } finally {
      frame.close();
    }
  }
}

function getNextTick(planned: number, now: number, intervalMs: number): number {
  return planned + intervalMs * Math.ceil((now - planned + 1) / intervalMs);
}

async function check(
  frame: VideoFrame,
  tick: number,
): Promise<Omit<FaceSample, 'takenAt'>> {
  const source = {
    image: frame,
    width: frame.displayWidth,
    height: frame.displayHeight,
  };
  const found = await runFaceDetector(source);
  const faces = findFaces(found.outputs);
  const count = faces.length;
  if (count !== 1) {
    // 여럿이면 누가 응시자인지 알 수 없다. 혼자 보일 때까지 미룬다.
    return { count, similarity: null, yaw: null };
  }
  const yaw = getHeadYaw(faces[0].landmarks);
  if (reference === null || tick < nextCompareTick) {
    return { count, similarity: null, yaw };
  }
  nextCompareTick = getNextTick(nextCompareTick || tick, tick, FACE_COMPARE_MS);
  try {
    const features = await describeFace(source, found);
    return {
      count,
      similarity: features && getSimilarity(features, reference),
      yaw,
    };
  } catch (error) {
    // 비교하지 못해도 얼굴은 계속 센다.
    reply({ type: 'compare-failed', message: String(error) });
    return { count, similarity: null, yaw };
  }
}
