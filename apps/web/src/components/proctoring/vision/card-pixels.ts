import {
  findMaskedPixels,
  type Masking,
  type Size,
} from '../identity/id-card-layout';
import type { CardOutline } from './card-outline';
import type { PixelImage } from './tensors';

/** 비스듬한 카드를 반듯하게 편다. 카드 바깥은 들어가지 않는다. */
export function straightenCard(
  source: PixelImage,
  outline: CardOutline,
  { width, height }: Size,
): PixelImage & { readonly data: Uint8ClampedArray<ArrayBuffer> } {
  const data = new Uint8ClampedArray(width * height * 4);
  const [a, b, c, d] = outline.map(({ x, y }) => ({
    x: x * source.width,
    y: y * source.height,
  }));
  // 가로와 세로가 1인 정사각형을 네 꼭짓점으로 옮기는 원근 변환
  const sumX = a.x - b.x + c.x - d.x;
  const sumY = a.y - b.y + c.y - d.y;
  const [bx, by, dx, dy] = [b.x - c.x, b.y - c.y, d.x - c.x, d.y - c.y];
  const scale = bx * dy - dx * by;
  const g = (sumX * dy - dx * sumY) / scale;
  const h = (bx * sumY - sumX * by) / scale;
  const right = { x: b.x - a.x + g * b.x, y: b.y - a.y + g * b.y };
  const down = { x: d.x - a.x + h * d.x, y: d.y - a.y + h * d.y };
  for (let row = 0; row < height; row++) {
    const v = (row + 0.5) / height;
    for (let column = 0; column < width; column++) {
      const u = (column + 0.5) / width;
      const depth = g * u + h * v + 1;
      copyPixel(
        source,
        (right.x * u + down.x * v + a.x) / depth - 0.5,
        (right.y * u + down.y * v + a.y) / depth - 0.5,
        data,
        (row * width + column) * 4,
      );
    }
  }
  return { data, width, height };
}

/** 가릴 자리를 검게 칠한다. 원래 값이 남지 않도록 받은 픽셀을 바로 바꾼다. */
export function maskPixels(card: PixelImage, masking: Masking): void {
  for (const { x, y, width, height } of findMaskedPixels(masking, card)) {
    for (let row = y; row < y + height; row++) {
      for (let column = x; column < x + width; column++) {
        const pixel = (row * card.width + column) * 4;
        card.data[pixel] = 0;
        card.data[pixel + 1] = 0;
        card.data[pixel + 2] = 0;
      }
    }
  }
}

/** 네 픽셀의 사이를 이어 읽는다. */
function copyPixel(
  { data, width, height }: PixelImage,
  x: number,
  y: number,
  target: Uint8ClampedArray,
  to: number,
): void {
  const left = Math.min(width - 2, Math.max(0, Math.floor(x)));
  const top = Math.min(height - 2, Math.max(0, Math.floor(y)));
  const toRight = Math.min(1, Math.max(0, x - left));
  const toBottom = Math.min(1, Math.max(0, y - top));
  const start = (top * width + left) * 4;
  const below = start + width * 4;
  for (let channel = 0; channel < 3; channel++) {
    const upper =
      data[start + channel] * (1 - toRight) +
      data[start + 4 + channel] * toRight;
    const lower =
      data[below + channel] * (1 - toRight) +
      data[below + 4 + channel] * toRight;
    target[to + channel] = upper * (1 - toBottom) + lower * toBottom;
  }
  target[to + 3] = 255;
}
