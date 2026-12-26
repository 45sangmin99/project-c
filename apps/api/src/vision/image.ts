import sharp, { type Sharp } from 'sharp';
import { InvalidImageError } from './errors.js';
import type { TensorData } from './onnx-worker.js';

/** 줄마다 빨강, 초록, 파랑이 이어지는 사진 */
export interface RgbImage {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;
}

interface Channel {
  /** 빨강 0, 초록 1, 파랑 2 */
  readonly source: 0 | 1 | 2;
  /** 0~255인 값을 `값 * scale + offset`으로 바꾼다. */
  readonly scale: number;
  readonly offset: number;
}

export interface TensorLayout {
  readonly size: number;
  readonly channels: readonly Channel[];
  /** 사진이 채우지 못한 오른쪽과 아래를 채우는 밝기(0~255). 기본값은 0이다. */
  readonly padding?: number;
}

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

/** 정사각형 안에 비율을 유지해 맞춘다. */
export function fitImage(jpeg: Buffer, size: number): Promise<RgbImage> {
  return readImage(jpeg, (image) =>
    image.resize(size, size, { fit: 'inside' }),
  );
}

/** 휴대폰이 사진에 적은 방향대로 세운 뒤 크기를 바꾼다. */
async function readImage(
  jpeg: Buffer,
  resize: (image: Sharp) => Sharp,
): Promise<RgbImage> {
  // sharp는 SVG나 PDF도 읽는다. 받기로 한 형식만 넘긴다.
  if (!jpeg.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    throw new InvalidImageError('JPEG 사진이 아닙니다');
  }
  try {
    const { data, info } = await resize(sharp(jpeg, { autoOrient: true }))
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { pixels: data, width: info.width, height: info.height };
  } catch (error) {
    throw new InvalidImageError('사진을 읽지 못했습니다', { cause: error });
  }
}

/** 사진마다 색을 따로 이어 붙인 정사각형 텐서로 바꾼다. 사진은 왼쪽 위에 둔다. */
export function toTensor(
  images: readonly RgbImage[],
  { size, channels, padding = 0 }: TensorLayout,
): TensorData {
  const planeLength = size * size;
  const values = new Float32Array(
    images.length * channels.length * planeLength,
  );
  images.forEach(({ pixels, width, height }, imageIndex) => {
    channels.forEach(({ source, scale, offset }, channelIndex) => {
      const start = (imageIndex * channels.length + channelIndex) * planeLength;
      values.fill(padding * scale + offset, start, start + planeLength);
      for (let y = 0; y < height; y++) {
        let from = y * width * 3 + source;
        const rowStart = start + y * size;
        for (let to = rowStart; to < rowStart + width; to++) {
          values[to] = pixels[from] * scale + offset;
          from += 3;
        }
      }
    });
  });
  return {
    data: values,
    dims: [images.length, channels.length, size, size],
  };
}
