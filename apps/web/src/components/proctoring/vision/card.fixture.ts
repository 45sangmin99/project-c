import { CARD_RATIO, READING_MARGIN } from '../identity/id-card-layout';
import type { CardOutline } from './card-outline';
import type { Point } from './face-detector';
import type { PixelImage } from './tensors';

type Color = readonly [number, number, number];

export interface Drawing {
  readonly width: number;
  readonly height: number;
  /** 시계 방향으로 돌린 각도 */
  readonly angle?: number;
  /** 카드 너비에 대한 비율 */
  readonly shiftX?: number;
  readonly shiftY?: number;
  readonly scale?: number;
  /** 세로만 늘리거나 줄인다. */
  readonly stretch?: number;
  readonly card?: Color;
  readonly ground?: Color;
  /** 카드 뒤에 놓을 판의 크기. 카드의 틀에 대한 비율이다. */
  readonly plate?: number;
  /** 카드 안의 색을 자리마다 다르게 할 때 넣는다. 가로와 세로가 1인 카드의 위치를 받는다. */
  readonly paint?: (x: number, y: number) => Color;
}

/** 틀 근처에 카드를 하나 그리고, 정답 꼭짓점을 함께 돌려준다. */
export function drawCard({
  width,
  height,
  angle = 0,
  shiftX = 0,
  shiftY = 0,
  scale = 1,
  stretch = 1,
  card = [232, 236, 226],
  ground = [92, 70, 52],
  plate = 0,
  paint = () => card,
}: Drawing): { readonly image: PixelImage; readonly corners: CardOutline } {
  const frameWidth = width / (1 + 2 * READING_MARGIN);
  const frameHeight = frameWidth / CARD_RATIO;
  const center = {
    x: width / 2 + shiftX * frameWidth,
    y: height / 2 + shiftY * frameWidth,
  };
  const cos = Math.cos((angle * Math.PI) / 180);
  const sin = Math.sin((angle * Math.PI) / 180);
  const cardWidth = frameWidth * scale;
  const cardHeight = frameHeight * scale * stretch;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - center.x;
      const dy = y + 0.5 - center.y;
      const u = (dx * cos + dy * sin) / cardWidth + 0.5;
      const v = (dy * cos - dx * sin) / cardHeight + 0.5;
      const isCard = u >= 0 && u < 1 && v >= 0 && v < 1;
      const isPlate =
        Math.abs(dx) < (frameWidth * plate) / 2 &&
        Math.abs(dy) < (frameHeight * plate) / 2;
      const color = isCard ? paint(u, v) : isPlate ? [150, 190, 220] : ground;
      data.set([...color, 255], (y * width + x) * 4);
    }
  }
  const place = (u: number, v: number): Point => ({
    x: (center.x + u * cardWidth * cos - v * cardHeight * sin) / width,
    y: (center.y + u * cardWidth * sin + v * cardHeight * cos) / height,
  });
  return {
    image: { data, width, height },
    corners: [
      place(-0.5, -0.5),
      place(0.5, -0.5),
      place(0.5, 0.5),
      place(-0.5, 0.5),
    ],
  };
}
