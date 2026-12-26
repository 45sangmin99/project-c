import sharp from 'sharp';
import type { TensorData } from './onnx-worker.js';

/** 사진이 깨졌거나 JPEG가 아니다. 다시 찍어야 한다. */
export class InvalidImageError extends Error {
  override readonly name = 'InvalidImageError';
}

/** 정사각형 안에 비율을 유지해 맞춘 RGB 사진 */
export interface FittedImage {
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
  /** 사진이 채우지 못한 오른쪽과 아래를 채우는 밝기(0~255) */
  readonly padding: number;
}

const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);

/** 휴대폰이 사진에 적은 방향대로 세운 뒤 줄인다. */
export async function fitImage(
  jpeg: Buffer,
  size: number,
): Promise<FittedImage> {
  // sharp는 SVG나 PDF도 읽는다. 받기로 한 형식만 넘긴다.
  if (!jpeg.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    throw new InvalidImageError('JPEG 사진이 아닙니다');
  }
  try {
    const { data, info } = await sharp(jpeg, { autoOrient: true })
      .resize(size, size, { fit: 'inside' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { pixels: data, width: info.width, height: info.height };
  } catch (error) {
    throw new InvalidImageError('사진을 읽지 못했습니다', { cause: error });
  }
}

/** 색마다 따로 이어 붙인 정사각형 텐서로 바꾼다. 사진은 왼쪽 위에 둔다. */
export function toTensor(
  { pixels, width, height }: FittedImage,
  { size, channels, padding }: TensorLayout,
): TensorData {
  const planeLength = size * size;
  const values = new Float32Array(channels.length * planeLength);
  channels.forEach(({ source, scale, offset }, channelIndex) => {
    const start = channelIndex * planeLength;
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
  return {
    type: 'float32',
    data: values,
    dims: [1, channels.length, size, size],
  };
}
