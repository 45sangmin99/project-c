import { findNumberShift } from '../vision/number-line';
import {
  findCardFrame,
  findMaskedPixels,
  findReadingArea,
  type IdCardKind,
  type Masking,
} from './id-card-layout';
import { createPhotoCanvas, discardCanvas, getPen } from './photo-canvas';

const MASK_COLOR = '#000';
const MAX_WIDTH = 1600;
/** 손가락으로 칠하는 굵기. 카드 너비에 대한 비율이다. */
const BRUSH_SCALE = 0.05;

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** 가린 사진과, 어디를 가렸는지 */
export interface MaskedCard {
  readonly photo: HTMLCanvasElement;
  readonly masking: Masking;
}

/**
 * 틀 안의 카드를 그리고 곧바로 정해진 자리를 칠한다. 칠한 픽셀은 원래 값이 남지 않는다.
 * 가리지 않은 이미지를 돌려주거나 따로 두지 않으므로, 원본은 이 함수 밖으로 나가지 않는다.
 */
export function takeMaskedPhoto(
  video: HTMLVideoElement,
  kind: IdCardKind,
): MaskedCard {
  const frame = findCardFrame({
    width: video.videoWidth,
    height: video.videoHeight,
  });
  const scale = Math.min(1, MAX_WIDTH / frame.width);
  const canvas = createPhotoCanvas(
    Math.round(frame.width * scale),
    Math.round(frame.height * scale),
  );
  const pen = getPen(canvas);
  pen.drawImage(
    video,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const card = pen.getImageData(0, 0, canvas.width, canvas.height);
  const masking = { kind, shift: findNumberShift(card, kind) };
  widenMasks(canvas, masking, 0);
  return { photo: canvas, masking };
}

/** 자동으로 읽을 장면을 카메라 화면에서 자른다. 카드를 찾는 Worker에만 넘기고 화면에는 남기지 않는다. */
export async function takeReadingArea(
  video: HTMLVideoElement,
): Promise<ImageBitmap> {
  const { area } = findReadingArea({
    width: video.videoWidth,
    height: video.videoHeight,
  });
  const canvas = createPhotoCanvas(
    Math.round(area.width),
    Math.round(area.height),
  );
  getPen(canvas).drawImage(
    video,
    area.x,
    area.y,
    area.width,
    area.height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  try {
    return await createImageBitmap(canvas);
  } finally {
    discardCanvas(canvas);
  }
}

/** Worker가 가린 사진을 응시자가 더 칠할 수 있는 캔버스로 옮긴다. */
export function toPhotoCanvas(image: ImageBitmap): HTMLCanvasElement {
  const canvas = createPhotoCanvas(image.width, image.height);
  getPen(canvas).drawImage(image, 0, 0);
  image.close();
  return canvas;
}

/** 정해진 자리를 widening만큼 넓혀 칠한다. 손가락으로 칠하기 어려울 때도 쓴다. */
export function widenMasks(
  canvas: HTMLCanvasElement,
  masking: Masking,
  widening: number,
): void {
  const pen = getPen(canvas);
  pen.fillStyle = MASK_COLOR;
  for (const mask of findMaskedPixels(masking, canvas, widening)) {
    pen.fillRect(mask.x, mask.y, mask.width, mask.height);
  }
}

/** 두 점을 잇는 굵은 선으로 더 가린다. 두 점이 같으면 동그랗게 칠한다. */
export function paintMask(
  canvas: HTMLCanvasElement,
  from: Point,
  to: Point,
): void {
  const pen = getPen(canvas);
  pen.strokeStyle = MASK_COLOR;
  pen.lineWidth = canvas.width * BRUSH_SCALE;
  pen.lineCap = 'round';
  pen.beginPath();
  pen.moveTo(from.x, from.y);
  pen.lineTo(to.x, to.y);
  pen.stroke();
}
