import { getSimilarity } from './face-recognizer';
import { readIdCard } from './id-card-reader';
import {
  createPen,
  describePhoto,
  infer,
  loadModel,
  readPixels,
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
  self.postMessage(reply, { transfer: listImages(reply) });
}

/** 복사하지 않고 화면으로 옮길 사진 */
function listImages(reply: VisionReply): ImageBitmap[] {
  return reply.success &&
    reply.result.type === 'read-card' &&
    reply.result.reading.status === 'read'
    ? [reply.result.reading.image]
    : [];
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
    case 'read-card':
      try {
        return {
          type: 'read-card',
          reading: await readIdCard(job.area, job.previous),
        };
      } finally {
        job.area.close();
      }
    case 'compare':
      try {
        return { type: 'compare', similarity: await compare(job) };
      } finally {
        job.idCard.close();
        job.face.close();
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

async function compare({ idCard, face }: CompareJob): Promise<number | null> {
  const idFeatures = await describePhoto(idCard);
  const faceFeatures = await describePhoto(face);
  return idFeatures && faceFeatures && getSimilarity(idFeatures, faceFeatures);
}
