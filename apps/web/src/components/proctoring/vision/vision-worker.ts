import { findLargestFace } from './face-detector';
import {
  ALIGNED_FACE_SIZE,
  alignFace,
  createRecognizerInput,
  getSimilarity,
  RECOGNIZER_INPUT,
} from './face-recognizer';
import {
  createPen,
  infer,
  loadModel,
  readPixels,
  runFaceDetector,
} from './model-runtime';
import {
  createDetectorInput,
  DETECTOR_IMAGE_SIZE,
  DETECTOR_INPUT,
  type Detection,
  readDetections,
} from './object-detector';
import type {
  CompareJob,
  VisionJob,
  VisionReply,
  VisionRequest,
  VisionResult,
} from './vision-messages';

// 휴대폰의 화면이 멈추지 않도록 모델을 따로 돌리는 Worker. 화면은 phone-vision.ts로 부른다.

/** 쓰는 쪽에서 더 거른다. 이보다 낮은 것은 화면으로 보내지 않는다. */
const MIN_DETECTION_SCORE = 0.3;

/** 메모리를 아끼도록 한 번에 하나씩 한다. */
let lastJob: Promise<unknown> = Promise.resolve();

self.addEventListener('message', ({ data }: MessageEvent<VisionRequest>) => {
  lastJob = lastJob.then(() => respond(data));
});

async function respond({ id, job }: VisionRequest): Promise<void> {
  let reply: VisionReply;
  try {
    reply = { id, success: true, result: await run(job) };
  } catch (error) {
    reply = { id, success: false, message: String(error) };
  }
  self.postMessage(reply);
}

async function run(job: VisionJob): Promise<VisionResult> {
  switch (job.type) {
    case 'prepare':
      await Promise.all(job.models.map(loadModel));
      return { type: 'prepare' };
    case 'detect':
      try {
        return { type: 'detect', detections: await detect(job.image) };
      } finally {
        job.image.close();
      }
    case 'compare':
      try {
        return { type: 'compare', similarity: await compare(job) };
      } finally {
        [job.idCard, ...job.faces].forEach((image) => image.close());
      }
    default:
      throw new Error(`처리하지 않은 일: ${job satisfies never}`);
  }
}

async function detect(image: ImageBitmap): Promise<Detection[]> {
  const pen = createPen(DETECTOR_IMAGE_SIZE);
  pen.drawImage(image, 0, 0, DETECTOR_IMAGE_SIZE, DETECTOR_IMAGE_SIZE);
  const outputs = await infer(
    'objectDetector',
    DETECTOR_INPUT,
    createDetectorInput(readPixels(pen)),
  );
  return readDetections(outputs, MIN_DETECTION_SCORE);
}

/** 얼굴 사진마다 비교해 평균을 낸다. 한 장만 비교할 때보다 같은 사람을 놓치거나 다른 사람을 비슷하다고 하는 일이 적다. */
async function compare({ idCard, faces }: CompareJob): Promise<number | null> {
  const idFeatures = await describeFace(idCard);
  if (!idFeatures) {
    return null;
  }
  const similarities: number[] = [];
  for (const face of faces) {
    const features = await describeFace(face);
    if (features) {
      similarities.push(getSimilarity(idFeatures, features));
    }
  }
  return similarities.length === 0
    ? null
    : similarities.reduce((sum, similarity) => sum + similarity, 0) /
        similarities.length;
}

/** 가장 큰 얼굴의 특징. 얼굴이 없으면 null이다. */
async function describeFace(image: ImageBitmap): Promise<Float32Array | null> {
  const { outputs: found, scale } = await runFaceDetector({
    image,
    width: image.width,
    height: image.height,
  });
  const face = findLargestFace(found);
  if (!face) {
    return null;
  }
  const pen = createPen(ALIGNED_FACE_SIZE);
  // 줄인 사진에서 찾은 자리를 원본의 자리로 바꾼 다음, 선명한 원본에서 자른다.
  const { a, b, c, d, e, f } = alignFace(
    face.landmarks.map(({ x, y }) => ({ x: x / scale, y: y / scale })),
  );
  pen.setTransform(a, b, c, d, e, f);
  pen.drawImage(image, 0, 0);
  const outputs = await infer(
    'faceRecognizer',
    RECOGNIZER_INPUT,
    createRecognizerInput(readPixels(pen)),
  );
  return outputs.fc1.data;
}
