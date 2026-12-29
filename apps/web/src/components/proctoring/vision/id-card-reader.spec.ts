import { beforeEach, expect, test, vi } from 'vitest';
import { findMaskedPixels, ID_CARD_LAYOUTS } from '../identity/id-card-layout';
import { drawCard, type Drawing } from './card.fixture';
import type { CardOutline } from './card-outline';
import type { Face } from './face-detector';
import { readIdCard } from './id-card-reader';
import { paintNumberLine } from './number-line.fixture';
import type { PixelImage } from './tensors';

// Node에는 캔버스가 없어 픽셀을 배열에 담는 가짜를 쓴다. 얼굴 모델 대신, 카드에 칠한 빨간 얼굴과 파란 턱의 자리를 찾는다.

type FakeImage = PixelImage & { close: () => void };

const fakes = vi.hoisted(() => ({
  /** 거꾸로 된 얼굴에도 모델이 주는 점수. 0이면 찾지 못한다. */
  turnedScore: 0,
}));

function createFakePen(width: number, height = width) {
  let pixels: PixelImage = {
    data: new Uint8ClampedArray(width * height * 4),
    width,
    height,
  };
  return {
    canvas: {
      width,
      height,
      read: () => pixels,
      transferToImageBitmap: () => pixels,
    },
    drawImage: (source: PixelImage) => {
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const from =
            (Math.floor(((y + 0.5) / height) * source.height) * source.width +
              Math.floor(((x + 0.5) / width) * source.width)) *
            4;
          data.set(source.data.subarray(from, from + 4), (y * width + x) * 4);
        }
      }
      pixels = { data, width, height };
    },
    putImageData: ({ data }: PixelImage) => {
      pixels = { data: data.slice(), width, height };
    },
  };
}

vi.mock('./model-runtime', () => ({
  createPen: (width: number, height?: number) => createFakePen(width, height),
  readPixels: ({ canvas }: ReturnType<typeof createFakePen>) => canvas.read(),
  runFaceDetector: ({
    image,
  }: {
    image: ReturnType<typeof createFakePen>['canvas'];
  }) => Promise.resolve({ outputs: image.read(), scale: 1 }),
}));
vi.mock('./face-detector', () => ({
  findLargestFace: (card: PixelImage) => findFakeFace(card),
}));

const ANY_CARD = { canMaskWidely: true };
const RED = [230, 30, 30] as const;
const BLUE = [30, 30, 230] as const;
const PALE = [232, 236, 226] as const;

function findCenter(
  { data, width, height }: PixelImage,
  channel: 0 | 2,
): { x: number; y: number } | null {
  let count = 0;
  const sum = { x: 0, y: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = (y * width + x) * 4;
      if (data[pixel + channel] > 180 && data[pixel + 2 - channel] < 90) {
        count++;
        sum.x += x;
        sum.y += y;
      }
    }
  }
  return count === 0 ? null : { x: sum.x / count, y: sum.y / count };
}

function findFakeFace(card: PixelImage): Face | undefined {
  const eyes = findCenter(card, 0);
  const mouth = findCenter(card, 2);
  if (!eyes || !mouth) {
    return undefined;
  }
  const isUpright = mouth.y > eyes.y;
  const score = isUpright ? 0.9 : fakes.turnedScore;
  if (score === 0) {
    return undefined;
  }
  const [top, bottom] = [eyes.y, mouth.y].sort((a, b) => a - b);
  const spread = card.width * 0.05;
  return {
    score,
    box: {
      x: eyes.x - spread,
      y: top,
      width: spread * 2,
      height: bottom - top,
    },
    landmarks: [
      { x: eyes.x - spread, y: top },
      { x: eyes.x + spread, y: top },
      { x: eyes.x, y: (top + bottom) / 2 },
      { x: eyes.x - spread, y: bottom },
      { x: eyes.x + spread, y: bottom },
    ],
  };
}

/** 사진 자리에 얼굴을, 정해진 자리에 주민등록번호 줄을 그린 신분증 */
function drawIdCard(
  kind: 'resident' | 'driver' | 'no-face',
  drawing: Partial<Drawing> & { readonly hasNumber?: boolean } = {},
): { readonly area: ImageBitmap; readonly outline: CardOutline } {
  const { image, corners } = drawCard({
    width: 800,
    height: 560,
    ...drawing,
    paint: (x, y) => {
      if (kind === 'no-face') {
        return PALE;
      }
      const { portrait } = ID_CARD_LAYOUTS[kind];
      const u = (x - portrait.x) / portrait.width;
      const v = (y - portrait.y) / portrait.height;
      const ink =
        drawing.hasNumber === false ? null : paintNumberLine(x, y, { kind });
      if (ink) {
        return ink;
      }
      if (u < 0.3 || u > 0.7 || v < 0.3 || v > 0.7) {
        return PALE;
      }
      return v < 0.5 ? RED : BLUE;
    },
  });
  const area: FakeImage = { ...image, close: () => undefined };
  return { area: area as unknown as ImageBitmap, outline: corners };
}

beforeEach(() => {
  fakes.turnedScore = 0;
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number,
      ) {}
    },
  );
});

test.each(['resident', 'driver'] as const)(
  '%s: 종류를 알아보고, 가릴 자리를 모두 칠한 그림만 돌려준다',
  async (kind) => {
    const { area, outline } = drawIdCard(kind, { angle: 3 });

    const reading = await readIdCard(area, {
      previous: outline,
      canMaskWidely: false,
    });

    expect(reading).toMatchObject({
      status: 'read',
      masking: { kind, shift: expect.anything() },
    });
    if (reading.status !== 'read') {
      return;
    }
    const { data, width, height } = reading.image as unknown as PixelImage;
    expect(width / height).toBeCloseTo(86 / 54, 1);
    const masks = findMaskedPixels(reading.masking, { width, height });
    let visibleCount = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const isMasked = masks.some(
          (mask) =>
            x >= mask.x &&
            x < mask.x + mask.width &&
            y >= mask.y &&
            y < mask.y + mask.height,
        );
        const pixel = (y * width + x) * 4;
        const sum = data[pixel] + data[pixel + 1] + data[pixel + 2];
        if (isMasked !== (sum === 0)) {
          throw new Error(`(${x}, ${y})을 잘못 칠했습니다.`);
        }
        visibleCount += isMasked ? 0 : 1;
      }
    }
    expect(visibleCount / (width * height)).toBeGreaterThan(0.2);
  },
);

test('거꾸로 들면 얼굴이 더 뚜렷한 방향으로 돌려 가린다', async () => {
  // 거꾸로 된 주민등록증은 사진이 왼쪽에 있어, 방향을 보지 않으면 운전면허증으로 잘못 안다.
  fakes.turnedScore = 0.65;
  const { area, outline } = drawIdCard('resident', { angle: 180 });
  const [a, b, c, d] = outline;

  expect(
    await readIdCard(area, { previous: [c, d, a, b], canMaskWidely: false }),
  ).toMatchObject({
    status: 'read',
    masking: { kind: 'resident' },
  });
});

test('처음 찾았거나 움직였으면 아직 찍지 않는다', async () => {
  const first = drawIdCard('resident');
  expect(
    await readIdCard(first.area, { previous: null, ...ANY_CARD }),
  ).toMatchObject({
    status: 'moving',
  });

  const moved = drawIdCard('resident', { shiftX: 0.06 });
  expect(
    await readIdCard(moved.area, { previous: first.outline, ...ANY_CARD }),
  ).toMatchObject({
    status: 'moving',
  });
});

test('얼굴이 없는 카드는 찍지 않는다', async () => {
  const { area, outline } = drawIdCard('no-face');

  const reading = await readIdCard(area, { previous: outline, ...ANY_CARD });

  expect(reading.status).toBe('unknown');
  expect(reading).not.toHaveProperty('image');
});

test('주민등록번호 줄을 찾지 못하면 다시 보고, 허락할 때만 넓게 가려 찍는다', async () => {
  const { area, outline } = drawIdCard('resident', { hasNumber: false });

  const first = await readIdCard(area, {
    previous: outline,
    canMaskWidely: false,
  });
  expect(first.status).toBe('unclear');
  expect(first).not.toHaveProperty('image');

  expect(
    await readIdCard(area, { previous: outline, canMaskWidely: true }),
  ).toMatchObject({
    status: 'read',
    masking: { kind: 'resident', shift: null },
  });
});
