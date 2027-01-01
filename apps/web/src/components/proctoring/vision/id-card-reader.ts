import {
  CARD_RATIO,
  type IdCardKind,
  type Masking,
} from '../identity/id-card-layout';
import {
  type CardOutline,
  findCardOutline,
  measureMovement,
  OUTLINE_IMAGE_WIDTH,
} from './card-outline';
import { maskPixels, straightenCard } from './card-pixels';
import { findLargestFace } from './face-detector';
import { findCardKind } from './id-card-kind';
import { createPen, readPixels, runFaceDetector } from './model-runtime';
import { findNumberShift } from './number-line';

// Worker에서 카메라 장면 하나를 읽는다. 가리지 않은 카드는 이 파일 밖으로 나가지 않는다.

/**
 * - searching: 카드의 네 변을 찾지 못했다
 * - moving: 찾았지만 앞의 장면에서 많이 움직였다
 * - unknown: 신분증의 사진 자리에서 얼굴을 찾지 못했다
 * - unclear: 주민등록번호 줄을 찾지 못해 생년월일을 남기고 가릴 수 없다
 * - read: 종류를 알아내 가렸다. image에는 가린 카드만 있다
 */
export type CardReading =
  | { readonly status: 'searching' }
  | {
      readonly status: 'moving' | 'unknown' | 'unclear';
      readonly outline: CardOutline;
    }
  | {
      readonly status: 'read';
      readonly masking: Masking;
      readonly image: ImageBitmap;
    };

/** 가린 사진의 가장 큰 너비 */
const MAX_WIDTH = 1600;
/** 이어진 두 장면에서 꼭짓점이 이보다 많이 움직이면 흔들렸거나 잘못 찾은 것으로 본다. */
const MAX_MOVEMENT = 0.03;

export interface ReadingHints {
  /** 바로 앞의 장면에서 찾은 윤곽. 없으면 null이다. */
  readonly previous: CardOutline | null;
  /** 주민등록번호 줄을 찾지 못하면 넓게 가려서라도 찍을지 */
  readonly canMaskWidely: boolean;
}

export async function readIdCard(
  area: ImageBitmap,
  { previous, canMaskWidely }: ReadingHints,
): Promise<CardReading> {
  const smallPen = createPen(
    OUTLINE_IMAGE_WIDTH,
    Math.round((OUTLINE_IMAGE_WIDTH * area.height) / area.width),
  );
  smallPen.drawImage(area, 0, 0, smallPen.canvas.width, smallPen.canvas.height);
  const outline = findCardOutline(readPixels(smallPen));
  if (!outline) {
    return { status: 'searching' };
  }
  if (!previous || measureMovement(outline, previous) > MAX_MOVEMENT) {
    return { status: 'moving', outline };
  }

  const areaPen = createPen(area.width, area.height);
  areaPen.drawImage(area, 0, 0);
  const areaPixels = readPixels(areaPen);
  const [a, b, c, d] = outline;
  // 거꾸로 들었을 수 있으므로 두 방향을 모두 보고 얼굴이 더 뚜렷한 쪽을 쓴다. 얼굴 모델은 거꾸로 된 얼굴도 가끔 찾는다.
  const upright = await examineCard(areaPixels, outline);
  const turned = await examineCard(areaPixels, [c, d, a, b]);
  const { card, pen, kind } = turned.score > upright.score ? turned : upright;
  if (kind === null) {
    return { status: 'unknown', outline };
  }
  const shift = findNumberShift(card, kind);
  if (!shift && !canMaskWidely) {
    return { status: 'unclear', outline };
  }
  const masking = { kind, shift };
  maskPixels(card, masking);
  pen.putImageData(card, 0, 0);
  return { status: 'read', masking, image: pen.canvas.transferToImageBitmap() };
}

interface ExaminedCard {
  readonly card: ImageData;
  readonly pen: OffscreenCanvasRenderingContext2D;
  /** 얼굴이 뚜렷한 정도. 얼굴이 없으면 0이다. */
  readonly score: number;
  readonly kind: IdCardKind | null;
}

async function examineCard(
  source: ImageData,
  outline: CardOutline,
): Promise<ExaminedCard> {
  const size = measureCard(source, outline);
  const { data } = straightenCard(source, outline, size);
  const card = new ImageData(data, size.width, size.height);
  const pen = createPen(size.width, size.height);
  pen.putImageData(card, 0, 0);
  const { outputs, scale } = await runFaceDetector({
    image: pen.canvas,
    ...size,
  });
  const face = findLargestFace(outputs);
  return {
    card,
    pen,
    score: face?.score ?? 0,
    kind: face
      ? findCardKind(face, {
          width: size.width * scale,
          height: size.height * scale,
        })
      : null,
  };
}

/** 카메라에 찍힌 크기보다 크게 늘리지 않는다. */
function measureCard(
  { width, height }: ImageData,
  [a, b]: CardOutline,
): { readonly width: number; readonly height: number } {
  const cardWidth = Math.min(
    MAX_WIDTH,
    Math.round(Math.hypot((a.x - b.x) * width, (a.y - b.y) * height)),
  );
  return { width: cardWidth, height: Math.round(cardWidth / CARD_RATIO) };
}
