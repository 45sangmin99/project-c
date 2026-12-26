import sharp from 'sharp';
import { expect, test } from 'vitest';
import { InvalidImageError } from './errors.js';
import {
  cropImage,
  decodeImage,
  fitImage,
  type RgbImage,
  stretchImage,
  toTensor,
} from './image.js';

const createJpeg = (width: number, height: number, orientation?: number) =>
  sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
    .withMetadata({ orientation })
    .jpeg()
    .toBuffer();

test('비율을 유지해 정사각형 안에 맞춘다', async () => {
  const image = await fitImage(await createJpeg(200, 100), 64);

  expect(image).toMatchObject({ width: 64, height: 32 });
  expect(image.pixels).toHaveLength(64 * 32 * 3);
});

test('휴대폰이 적은 방향대로 세운다', async () => {
  const image = await fitImage(await createJpeg(200, 100, 6), 64);

  expect(image).toMatchObject({ width: 32, height: 64 });
});

test('흑백 사진도 RGB로 읽는다', async () => {
  const gray = await sharp(await createJpeg(20, 20))
    .grayscale()
    .jpeg()
    .toBuffer();

  expect((await fitImage(gray, 8)).pixels).toHaveLength(8 * 8 * 3);
});

test('JPEG가 아니거나 깨진 사진은 InvalidImageError로 알린다', async () => {
  const jpeg = await createJpeg(200, 100);
  const png = await sharp(jpeg).png().toBuffer();

  for (const photo of [png, jpeg.subarray(0, 100), Buffer.alloc(0)]) {
    await expect(fitImage(photo, 64)).rejects.toThrow(InvalidImageError);
  }
});

test('늘린 사진은 방향대로 세운 정사각형이고, 줄이지 않은 사진은 원본의 크기다', async () => {
  const jpeg = await createJpeg(200, 100, 6);

  expect(await stretchImage(jpeg, 64)).toMatchObject({ width: 64, height: 64 });
  expect(await decodeImage(jpeg)).toMatchObject({ width: 100, height: 200 });
});

test('아주 큰 사진은 한도까지 줄여 읽는다', async () => {
  const image = await decodeImage(await createJpeg(8192, 16));

  expect(image).toMatchObject({ width: 4096, height: 8 });
});

test('상자가 걸친 픽셀까지 자르고 사진 밖은 뺀다', async () => {
  // 세로줄마다 빨강이 0, 10, 20, ... 90인 사진
  const image: RgbImage = {
    pixels: Uint8Array.from({ length: 10 * 2 * 3 }, (_, i) =>
      i % 3 === 0 ? (Math.floor(i / 3) % 10) * 10 : 0,
    ),
    width: 10,
    height: 2,
  };
  const readReds = async (x: number, width: number, size: number) => {
    const { pixels } = await cropImage(
      image,
      { x, y: 0, width, height: 1 },
      size,
    );
    return Array.from({ length: size }, (_, column) => pixels[column * 3]);
  };

  expect(await readReds(0.35, 0.1, 2)).toEqual([30, 40]);
  expect(await readReds(-0.5, 0.7, 2)).toEqual([0, 10]);
  expect(await readReds(0.85, 0.9, 2)).toEqual([80, 90]);
  // 너비가 없거나 끝에 붙은 상자도 한 픽셀은 자른다.
  expect(await readReds(1, 0, 1)).toEqual([90]);
});

test('색마다 나눠 담고 남는 곳을 채운다', () => {
  const tensor = toTensor(
    // 빨강 1, 2와 초록 10, 20과 파랑 100, 200인 두 칸
    [{ pixels: Uint8Array.of(1, 10, 100, 2, 20, 200), width: 2, height: 1 }],
    {
      size: 2,
      channels: [
        { source: 2, scale: 1, offset: 0 },
        { source: 0, scale: 2, offset: 1 },
      ],
      padding: 5,
    },
  );

  expect(tensor).toEqual({
    data: Float32Array.of(100, 200, 5, 5, 3, 5, 11, 11),
    dims: [1, 2, 2, 2],
  });
});

test('여러 장은 순서대로 이어 붙인다', () => {
  const createDot = (red: number): RgbImage => ({
    pixels: Uint8Array.of(red, 0, 0),
    width: 1,
    height: 1,
  });

  const tensor = toTensor([createDot(1), createDot(2)], {
    size: 1,
    channels: [
      { source: 0, scale: 1, offset: 0 },
      { source: 1, scale: 1, offset: 7 },
    ],
  });

  expect(tensor).toEqual({
    data: Float32Array.of(1, 7, 2, 7),
    dims: [2, 2, 1, 1],
  });
});
