import { getAverageSimilarity } from './face-recognizer';
import {
  createPen,
  describeFaces,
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

async function compare({ idCard, faces }: CompareJob): Promise<number | null> {
  const [idFeatures] = await describeFaces([idCard]);
  return idFeatures === undefined
    ? null
    : getAverageSimilarity(idFeatures, await describeFaces(faces));
}
