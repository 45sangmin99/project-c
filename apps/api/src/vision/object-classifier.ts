import { type Box, clampToRatio } from './boxes.js';
import { cropImage, type RgbImage, toTensor } from './image.js';
import type { Tensors } from './onnx-worker.js';

// SigLIP2의 이미지 부분. 잘라 낸 사진이 어떤 문구와 가장 비슷한지 본다.

const CROP_SIZE = 224;
/** 물건의 둘레도 조금 보이도록 상자의 네 변을 이 비율만큼 넓힌다. */
const CROP_MARGIN = 0.12;
export const CLASSIFIER_OUTPUTS = ['pooler_output'];

/** 문구 하나를 SigLIP2의 글자 부분으로 계산한 값 */
export interface TextEmbedding<Name extends string> {
  /** 이 문구가 뜻하는 물건. 찾지 않는 물건이면 null */
  readonly name: Name | null;
  /** 길이가 1인 벡터 */
  readonly vector: Float32Array;
}

/**
 * 상자마다 잘라 한 번에 넣을 입력을 만든다. int8 모델은 함께 넣은 사진에 따라 값이 조금 달라진다. 모두 한 번에
 * 넣고 정확도를 쟀으므로 나눠 넣지 않는다.
 */
export async function createClassifierInputs(
  image: RgbImage,
  boxes: readonly Box[],
): Promise<Tensors> {
  const crops = await Promise.all(
    boxes.map((box) => cropImage(image, widenBox(box), CROP_SIZE)),
  );
  return {
    pixel_values: toTensor(crops, {
      size: CROP_SIZE,
      channels: ([0, 1, 2] as const).map((source) => ({
        source,
        scale: 1 / 127.5,
        offset: -1,
      })),
    }),
  };
}

function widenBox({ x, y, width, height }: Box): Box {
  return {
    x: x - CROP_MARGIN * width,
    y: y - CROP_MARGIN * height,
    width: (1 + 2 * CROP_MARGIN) * width,
    height: (1 + 2 * CROP_MARGIN) * height,
  };
}

/**
 * 잘라 낸 사진마다 names의 같은 자리에 있는 물건일 확률(0~1)을 돌려준다. 모든 문구의 확률을 더하면 1이고,
 * 같은 물건을 뜻하는 문구의 확률은 더한다. scale은 모델이 학습한 배율이다.
 */
export function readProbabilities<Name extends string>(
  { pooler_output: output }: Tensors,
  names: readonly Name[],
  texts: readonly TextEmbedding<Name>[],
  scale: number,
): number[] {
  const length = output.dims[1];
  return names.map((name, row) => {
    const vector = Array.from(
      output.data.subarray(row * length, (row + 1) * length),
    );
    const norm = Math.hypot(...vector);
    const logits = texts.map(
      (text) => (scale * getDotProduct(vector, text.vector)) / norm,
    );
    const highest = Math.max(...logits);
    const weights = logits.map((logit) => Math.exp(logit - highest));
    const sum = (values: readonly number[]) =>
      values.reduce((total, value) => total + value, 0);
    const matched = weights.filter((_, index) => texts[index].name === name);
    // 더하는 순서가 달라 1을 아주 조금 넘을 수 있다.
    return clampToRatio(sum(matched) / sum(weights));
  });
}

function getDotProduct(a: readonly number[], b: Float32Array): number {
  return a.reduce((total, value, index) => total + value * b[index], 0);
}
