import type { IdCardKind } from '../identity/id-card-layout';
import type { PixelImage } from './tensors';

type Color = readonly [number, number, number];

/** 견본에서 잰 줄표의 자리와 숫자의 간격, 높이 */
const LINES = {
  resident: { x: 0.2815, y: 0.4245, pitch: 0.0287, gap: 0.0287, height: 0.05 },
  driver: { x: 0.5346, y: 0.3705, pitch: 0.0229, gap: 0.019, height: 0.057 },
} as const;
const INK: Color = [45, 45, 45];

interface NumberDrawing {
  readonly kind: IdCardKind;
  /** 견본의 자리에서 옮길 만큼. 카드의 가로와 세로에 대한 비율이다. */
  readonly shiftX?: number;
  readonly shiftY?: number;
}

/** 카드의 이 자리에 숫자의 획이나 줄표가 있으면 글자의 색을, 없으면 null을 돌려준다. */
export function paintNumberLine(
  x: number,
  y: number,
  { kind, shiftX = 0, shiftY = 0 }: NumberDrawing,
): Color | null {
  const { pitch, gap, height, ...dash } = LINES[kind];
  const dx = x - dash.x - shiftX;
  const dy = y - dash.y - shiftY;
  if (Math.abs(dx) < pitch * 0.3 && Math.abs(dy) < height * 0.08) {
    return INK;
  }
  const count = dx < 0 ? 6 : 7;
  const index = Math.round((Math.abs(dx) - gap) / pitch);
  if (index < 0 || index >= count || Math.abs(dy) > height / 2) {
    return null;
  }
  // 숫자 0처럼 가운데가 빈 네모
  const inX = Math.abs(Math.abs(dx) - gap - index * pitch) / (pitch * 0.36);
  const inY = Math.abs(dy) / (height / 2);
  return inX <= 1 && (inX > 0.45 || inY > 0.7) ? INK : null;
}

export function drawNumberCard(
  { width, height }: { readonly width: number; readonly height: number },
  drawing: NumberDrawing,
): PixelImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const color = paintNumberLine(
        (x + 0.5) / width,
        (y + 0.5) / height,
        drawing,
      ) ?? [232, 236, 226];
      data.set([...color, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
