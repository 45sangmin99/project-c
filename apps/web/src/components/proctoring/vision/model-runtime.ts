import { BROWSER_MODELS, type BrowserModel } from '@project-c/contracts';
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm';
import {
  createFaceInput,
  FACE_IMAGE_SIZE,
  FACE_INPUT,
  findLargestFace,
} from './face-detector';
import {
  ALIGNED_FACE_SIZE,
  alignFace,
  createRecognizerInput,
  RECOGNIZER_INPUT,
} from './face-recognizer';
import type { TensorData, Tensors } from './tensors';

// Worker에서 모델을 받아 돌린다. 휴대폰의 vision-worker.ts와 컴퓨터의 face-count-worker.ts가 함께 쓴다.
// 기기마다 결과가 달라지지 않도록 WebGPU를 쓰지 않는다. 스레드를 여러 개 쓰려면 페이지 전체에 COOP와 COEP 헤더가
// 필요하므로 하나만 쓴다.
env.wasm.numThreads = 1;

const sessions = new Map<BrowserModel, Promise<InferenceSession>>();

/** 받거나 켜지 못했으면 다음에 쓸 때 다시 받는다. */
export function loadModel(model: BrowserModel): Promise<InferenceSession> {
  const loading = sessions.get(model) ?? downloadModel(model);
  sessions.set(model, loading);
  loading.catch(() => sessions.delete(model));
  return loading;
}

async function downloadModel(model: BrowserModel): Promise<InferenceSession> {
  const response = await fetch(
    new URL(`/api/proctoring/models/${BROWSER_MODELS[model]}`, self.origin),
  );
  if (!response.ok) {
    throw new Error(`모델을 받지 못했습니다: ${response.status}`);
  }
  return InferenceSession.create(new Uint8Array(await response.arrayBuffer()), {
    // SFace는 켤 때마다 고칠 수 없는 경고를 수백 줄 남긴다. 오류만 적는다.
    logSeverityLevel: 3,
  });
}

export async function infer(
  model: BrowserModel,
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

export interface FaceSource {
  readonly image: CanvasImageSource;
  readonly width: number;
  readonly height: number;
}

interface FoundFaces {
  readonly outputs: Tensors;
  /** 결과의 자리를 이 값으로 나누면 원본의 자리다. */
  readonly scale: number;
}

/** 사진을 줄여 얼굴 모델에 넣는다. */
export async function runFaceDetector({
  image,
  width,
  height,
}: FaceSource): Promise<FoundFaces> {
  const scale = FACE_IMAGE_SIZE / Math.max(width, height);
  const pen = createPen(FACE_IMAGE_SIZE);
  pen.drawImage(image, 0, 0, width * scale, height * scale);
  const outputs = await infer(
    'faceDetector',
    FACE_INPUT,
    createFaceInput(readPixels(pen)),
  );
  return { outputs, scale };
}

/** 가장 큰 얼굴의 특징. 얼굴이 없으면 null이다. */
export async function describeFace(
  { image }: FaceSource,
  { outputs: found, scale }: FoundFaces,
): Promise<Float32Array | null> {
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

/** 사진마다 가장 큰 얼굴의 특징. 얼굴이 없는 사진은 뺀다. */
export async function describeFaces(
  images: readonly ImageBitmap[],
): Promise<Float32Array[]> {
  const features: Float32Array[] = [];
  for (const image of images) {
    const source = { image, width: image.width, height: image.height };
    const found = await describeFace(source, await runFaceDetector(source));
    if (found) {
      features.push(found);
    }
  }
  return features;
}

/** 검은 정사각형 캔버스 */
export function createPen(size: number): OffscreenCanvasRenderingContext2D {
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

export function readPixels(pen: OffscreenCanvasRenderingContext2D): ImageData {
  return pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
}
