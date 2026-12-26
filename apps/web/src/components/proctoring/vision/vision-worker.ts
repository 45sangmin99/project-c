import { PHONE_MODELS, type PhoneModel } from '@project-c/contracts';
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import {
  createFaceInput,
  FACE_IMAGE_SIZE,
  FACE_INPUT,
  type Face,
  findLargestFace,
} from './face-detector';
import {
  ALIGNED_FACE_SIZE,
  alignFace,
  createRecognizerInput,
  getSimilarity,
  RECOGNIZER_INPUT,
} from './face-recognizer';
import {
  createDetectorInput,
  DETECTOR_IMAGE_SIZE,
  DETECTOR_INPUT,
  type Detection,
  readDetections,
} from './object-detector';
import type { TensorData, Tensors } from './tensors';
import type {
  VisionJob,
  VisionReply,
  VisionRequest,
  VisionResult,
} from './vision-messages';

// 휴대폰의 화면이 멈추지 않도록 모델을 따로 돌리는 Worker. 화면은 phone-vision.ts로 부른다.
// 기기마다 결과가 달라지지 않도록 WebGPU를 쓰지 않는다. 스레드를 여러 개 쓰려면 페이지 전체에 COOP와 COEP 헤더가
// 필요하므로 하나만 쓴다.
env.wasm.numThreads = 1;

/** 쓰는 쪽에서 더 거른다. 이보다 낮은 것은 화면으로 보내지 않는다. */
const MIN_DETECTION_SCORE = 0.3;

const sessions = new Map<PhoneModel, Promise<InferenceSession>>();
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
        return { type: 'compare', similarity: await compare(...job.images) };
      } finally {
        job.images.forEach((image) => image.close());
      }
    default:
      throw new Error(`처리하지 않은 일: ${job satisfies never}`);
  }
}

/** 받거나 켜지 못했으면 다음에 쓸 때 다시 받는다. */
function loadModel(model: PhoneModel): Promise<InferenceSession> {
  const loading = sessions.get(model) ?? downloadModel(model);
  sessions.set(model, loading);
  loading.catch(() => sessions.delete(model));
  return loading;
}

async function downloadModel(model: PhoneModel): Promise<InferenceSession> {
  const response = await fetch(
    new URL(`/api/proctoring/models/${PHONE_MODELS[model]}`, self.origin),
  );
  if (!response.ok) {
    throw new Error(`모델을 받지 못했습니다: ${response.status}`);
  }
  return InferenceSession.create(new Uint8Array(await response.arrayBuffer()), {
    // SFace는 켤 때마다 고칠 수 없는 경고를 수백 줄 남긴다. 오류만 적는다.
    logSeverityLevel: 3,
  });
}

async function infer(
  model: PhoneModel,
  inputName: string,
  { data, dims }: TensorData,
): Promise<Tensors> {
  const session = await loadModel(model);
  const outputs = await session.run({
    [inputName]: new Tensor('float32', data, dims),
  });
  return Object.fromEntries(
    Object.entries(outputs).map(([name, output]) => {
      if (!(output.data instanceof Float32Array)) {
        throw new Error(`모델이 숫자가 아닌 값을 돌려주었습니다: ${name}`);
      }
      return [name, { data: output.data, dims: output.dims }];
    }),
  );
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

async function compare(
  first: ImageBitmap,
  second: ImageBitmap,
): Promise<number | null> {
  const features = await describeFace(first);
  const otherFeatures = features && (await describeFace(second));
  return features && otherFeatures
    ? getSimilarity(features, otherFeatures)
    : null;
}

/** 가장 큰 얼굴의 특징. 얼굴이 없으면 null이다. */
async function describeFace(image: ImageBitmap): Promise<Float32Array | null> {
  const scale = FACE_IMAGE_SIZE / Math.max(image.width, image.height);
  const face = await findFace(image, scale);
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

async function findFace(
  image: ImageBitmap,
  scale: number,
): Promise<Face | undefined> {
  const pen = createPen(FACE_IMAGE_SIZE);
  pen.drawImage(image, 0, 0, image.width * scale, image.height * scale);
  return findLargestFace(
    await infer('faceDetector', FACE_INPUT, createFaceInput(readPixels(pen))),
  );
}

/** 검은 정사각형 캔버스 */
function createPen(size: number): OffscreenCanvasRenderingContext2D {
  const pen = new OffscreenCanvas(size, size).getContext('2d', {
    alpha: false,
    willReadFrequently: true,
  });
  if (!pen) {
    throw new Error('캔버스에 그릴 수 없습니다.');
  }
  pen.imageSmoothingQuality = 'high';
  return pen;
}

function readPixels(pen: OffscreenCanvasRenderingContext2D): ImageData {
  return pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
}
