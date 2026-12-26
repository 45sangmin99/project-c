/** 모델에 넣거나 모델이 돌려준 값 */
export interface TensorData {
  readonly data: Float32Array;
  readonly dims: readonly number[];
}

export type Tensors = Readonly<Record<string, TensorData>>;

/** 캔버스에서 읽은 픽셀. 빨강, 초록, 파랑, 투명도가 이어진다. */
export type PixelImage = Pick<ImageData, 'data' | 'width' | 'height'>;

interface TensorLayout {
  /** 앞에서부터 넣을 색. 빨강 0, 초록 1, 파랑 2 */
  readonly channels: readonly (0 | 1 | 2)[];
  /** 0~255인 값에 곱한다. */
  readonly scale: number;
}

/** 색을 따로 이어 붙인 텐서로 바꾼다. */
export function toTensor(
  { data, width, height }: PixelImage,
  { channels, scale }: TensorLayout,
): TensorData {
  const planeLength = width * height;
  const values = new Float32Array(channels.length * planeLength);
  channels.forEach((channel, index) => {
    const start = index * planeLength;
    for (let i = 0; i < planeLength; i++) {
      values[start + i] = data[i * 4 + channel] * scale;
    }
  });
  return { data: values, dims: [1, channels.length, height, width] };
}
