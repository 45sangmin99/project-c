import type {
  BrowserModel,
  CheckedPhotoKind,
  FaceMatch,
  FoundObject,
} from '@project-c/contracts';
import { findFacePhoto } from '../identity/photo-api';
import type { CardOutline } from './card-outline';
import { findDeskObjects } from './desk-objects';
import type { CardReading } from './id-card-reader';
import type { Detection } from './object-detector';
import { findPlacementParts } from './placement-parts';
import {
  findSuspiciousObjects,
  findSurroundingClutter,
} from './suspicious-objects';
import type {
  VisionJob,
  VisionReply,
  VisionRequest,
  VisionResult,
} from './vision-messages';

// 시작하기 전에 찍은 사진을 휴대폰에서 직접 확인한다. 휴대폰의 메모리를 아끼도록 지금 단계에서 쓰는 모델만 켠다.
// 확인하지 못해도 응시자는 넘어갈 수 있으므로, 실패하면 오류를 던지지 않고 null을 돌려준다.

export type VisionTask = 'faces' | 'objects';

const MODELS: Readonly<Record<VisionTask, readonly BrowserModel[]>> = {
  faces: ['faceDetector', 'faceRecognizer'],
  objects: ['objectDetector'],
};

const FINDERS: Readonly<
  Record<CheckedPhotoKind, (detections: readonly Detection[]) => FoundObject[]>
> = {
  desk: (detections) => findDeskObjects(detections),
  surroundings: findSurroundingClutter,
  placement: (detections) => [
    ...findPlacementParts(detections),
    ...findSuspiciousObjects(detections),
  ],
};

/** 모델을 받는 시간까지 합쳐 이만큼 기다린다. 응시자를 보낸 뒤에도 모델은 계속 받아 다음 사진에 쓴다. */
const TIMEOUT_MS = 30_000;

interface Engine {
  readonly task: VisionTask;
  /** 모델을 모두 받아 켰는지 */
  isReady(): boolean;
  /** images는 복사하지 않고 Worker로 옮길 사진이다. */
  run(job: VisionJob, images?: readonly ImageBitmap[]): Promise<VisionResult>;
  close(): void;
}

/** 단계를 넘어가 모델을 껐다. 신분증을 비추는 동안에는 늘 읽고 있으므로 흔한 일이고 문제가 아니다. */
class EngineClosedError extends Error {}

let engine: Engine | null = null;

/** 응시자가 사진을 찍기 전에 모델을 받아 둔다. 쓰지 않는 단계에서는 null을 넣어 메모리를 돌려준다. */
export function prepareVision(task: VisionTask | null): void {
  if (task === null) {
    closeEngine();
  } else if (engine?.task !== task) {
    openEngine(task);
  }
}

/** 책상과 주변에서는 치울 것을, 배치에서는 모니터와 상반신까지 찾는다. */
export async function findObjects(
  kind: CheckedPhotoKind,
  photo: Blob,
): Promise<FoundObject[] | null> {
  return await tryWithin(async (current) => {
    const image = await createImageBitmap(photo);
    const result = await current.run({ type: 'detect', image }, [image]);
    if (result.type !== 'detect') {
      throw new Error(`다른 일의 결과를 받았습니다: ${result.type}`);
    }
    return FINDERS[kind](result.detections);
  }, 'objects');
}

/** 카메라 장면에서 신분증을 찾아 가린다. area는 Worker로 옮기므로 다시 쓸 수 없다. */
export async function readCard(
  area: ImageBitmap,
  previous: CardOutline | null,
): Promise<CardReading | null> {
  return await tryWithin(async (current) => {
    const result = await current.run({ type: 'read-card', area, previous }, [
      area,
    ]);
    if (result.type !== 'read-card') {
      throw new Error(`다른 일의 결과를 받았습니다: ${result.type}`);
    }
    return result.reading;
  }, 'faces');
}

/** 가린 신분증의 얼굴과, 컴퓨터에서 찍은 얼굴 사진을 비교한다. 얼굴 사진이 없으면 비교하지 않는다. */
export async function compareWithFacePhoto(
  sessionId: string,
  idCard: HTMLCanvasElement,
): Promise<FaceMatch | null> {
  // 기다리는 동안 응시자가 더 칠하거나 버릴 수 있으므로 먼저 복사한다.
  const idCardImage = createImageBitmap(idCard);
  return await tryWithin(async (current) => {
    const portrait = await idCardImage;
    const found = await findFacePhoto(sessionId);
    if (!found) {
      portrait.close();
      return null;
    }
    const face = await createImageBitmap(found.image);
    const result = await current.run(
      { type: 'compare', idCard: portrait, face },
      [portrait, face],
    );
    if (result.type !== 'compare') {
      throw new Error(`다른 일의 결과를 받았습니다: ${result.type}`);
    }
    return { facePhotoId: found.id, similarity: result.similarity };
  }, 'faces');
}

async function tryWithin<T>(
  check: (current: Engine) => Promise<T>,
  task: VisionTask,
): Promise<T | null> {
  const current = engine?.task === task ? engine : openEngine(task);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      check(current),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('사진을 제때 확인하지 못했습니다.'));
          // 모델을 켰는데도 끝나지 않으면 멈춘 것이다. 아직 받는 중이면 받던 것을 버리지 않는다.
          if (engine === current && current.isReady()) {
            closeEngine();
          }
        }, TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    if (!(error instanceof EngineClosedError)) {
      reportError(error);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 앞의 단계에서 쓰던 모델을 끄고, 이 단계의 모델을 받기 시작한다. */
function openEngine(task: VisionTask): Engine {
  closeEngine();
  const opened = createEngine(task);
  engine = opened;
  opened
    .run({ type: 'prepare', models: MODELS[task] })
    .catch((error: unknown) => {
      // 받는 도중에 단계를 넘어갔으면 문제가 아니다. 받지 못했으면 다음 사진을 확인할 때 새로 켠다.
      if (engine === opened) {
        reportError(error);
        closeEngine();
      }
    });
  return opened;
}

function closeEngine(): void {
  engine?.close();
  engine = null;
}

interface Waiter {
  readonly resolve: (result: VisionResult) => void;
  readonly reject: (error: Error) => void;
}

function createEngine(task: VisionTask): Engine {
  const worker = new Worker(new URL('./vision-worker.ts', import.meta.url), {
    type: 'module',
  });
  const waiters = new Map<number, Waiter>();
  let lastId = 0;
  let isReady = false;

  function rejectAll(error: Error): void {
    waiters.forEach(({ reject }) => reject(error));
    waiters.clear();
  }

  worker.addEventListener('message', ({ data }: MessageEvent<VisionReply>) => {
    const waiter = waiters.get(data.id);
    waiters.delete(data.id);
    if (data.success) {
      // 처음 시키는 일이 준비이므로, 무엇이든 해냈으면 모델이 켜진 것이다.
      isReady = true;
      waiter?.resolve(data.result);
    } else {
      waiter?.reject(new Error(data.message));
      discard();
    }
  });
  worker.addEventListener('error', ({ message }) => {
    rejectAll(new Error(`모델을 돌리지 못했습니다. ${message}`));
    discard();
  });
  const created: Engine = {
    task,
    isReady: () => isReady,
    run: (job, images = []) =>
      new Promise((resolve, reject) => {
        lastId++;
        waiters.set(lastId, { resolve, reject });
        const request: VisionRequest = { id: lastId, job };
        worker.postMessage(request, [...images]);
      }),
    close() {
      worker.terminate();
      rejectAll(new EngineClosedError('사진 확인을 그만두었습니다.'));
    },
  };

  /** 한 번 실패한 Worker는 메모리가 모자라 멈췄을 수 있으므로 다시 쓰지 않는다. */
  function discard(): void {
    if (engine === created) {
      closeEngine();
    }
  }
  return created;
}
