import {
  type Box,
  clampToRatio,
  removeOverlaps,
  type ScoredBox,
} from './boxes.js';
import { type FittedImage, toTensor } from './image.js';
import type { Tensors } from './onnx-worker.js';

// Google OWLv2. 입력과 결과의 뜻은 Hugging Face의 Owlv2Processor를 따른다.

export const OBJECT_IMAGE_SIZE = 960;
export const OBJECT_OUTPUTS = ['logits', 'pred_boxes'];
/** 모델이 받는 문구 하나의 길이. 넘는 부분은 자른다. */
const MAX_TOKENS = 16;
/** 조정용 사진에서 고른 값. 낮추면 더 찾지만 잘못 찾는 것도 늘어난다. */
const MIN_SCORE = 0.3;
const MAX_OVERLAP = 0.5;
/** CLIP의 평균과 표준편차 */
const MEANS = [0.48145466, 0.4578275, 0.40821073];
const DEVIATIONS = [0.26862954, 0.26130258, 0.27577711];
const GRAY = 127.5;

interface TextTokenizer {
  encode(text: string): { ids: number[] };
}

/** 찾은 물건 하나. name은 부른 쪽이 준 이름이다. */
export interface DetectedObject<Name extends string> extends ScoredBox {
  readonly name: Name;
}

export interface ObjectDescription<Name extends string> {
  /** 결과에 적을 이름 */
  readonly name: Name;
  /** 모델에 물어볼 영어 문구. 여러 개면 하나만 맞아도 찾은 것으로 본다. */
  readonly texts: readonly string[];
  /** 이 점수부터 찾은 것으로 본다. 기본값은 0.3이다. */
  readonly minScore?: number;
}

/** 모델에 물어볼 문구 하나. 사진과 가장 잘 맞는 문구의 이름을 쓴다. */
export interface ObjectPrompt<Name extends string> {
  /** 결과에서 뺄 물건이면 null */
  readonly name: Name | null;
  readonly text: string;
  readonly minScore: number;
}

/**
 * 찾는 물건으로 착각하기 쉬운 것들. 함께 물어보면 노트북을 태블릿이라고 하는 식의
 * 실수가 줄어든다.
 */
const LOOKALIKES = [
  'laptop',
  'computer monitor',
  'keyboard',
  'computer mouse',
  'trackpad',
  'sheet of paper',
  'telephone',
  'calculator',
  'pen',
  'box',
  'mug',
];

export function createPrompts<Name extends string>(
  descriptions: readonly ObjectDescription<Name>[],
): ObjectPrompt<Name>[] {
  const prompts = descriptions.flatMap(
    ({ name, texts, minScore = MIN_SCORE }) =>
      texts.map((text) => ({ name, text, minScore })),
  );
  const asked = new Set(prompts.map(({ text }) => text));
  const lookalikes = LOOKALIKES.filter((text) => !asked.has(text));
  return [
    ...prompts,
    ...lookalikes.map((text) => ({
      name: null,
      text,
      minScore: MIN_SCORE,
    })),
  ];
}

export function createObjectInputs(
  image: FittedImage,
  texts: readonly string[],
  tokenizer: TextTokenizer,
): Tensors {
  return {
    ...createTextInputs(texts, tokenizer),
    pixel_values: toTensor(image, {
      size: OBJECT_IMAGE_SIZE,
      channels: ([0, 1, 2] as const).map((source) => ({
        source,
        scale: 1 / 255 / DEVIATIONS[source],
        offset: -MEANS[source] / DEVIATIONS[source],
      })),
      padding: GRAY,
    }),
  };
}

function createTextInputs(
  texts: readonly string[],
  tokenizer: TextTokenizer,
): Tensors {
  const ids = new BigInt64Array(texts.length * MAX_TOKENS);
  const mask = new BigInt64Array(ids.length);
  texts.forEach((text, row) => {
    const tokens = tokenizer.encode(text).ids;
    // 모델은 끝 토큰의 자리에서 뜻을 읽는다. 긴 문구를 잘라도 끝 토큰은 남긴다.
    tokens.splice(MAX_TOKENS - 1, tokens.length - MAX_TOKENS);
    tokens.forEach((token, column) => {
      ids[row * MAX_TOKENS + column] = BigInt(token);
      mask[row * MAX_TOKENS + column] = 1n;
    });
  });
  const dims = [texts.length, MAX_TOKENS];
  return {
    input_ids: { type: 'int64', data: ids, dims },
    attention_mask: { type: 'int64', data: mask, dims },
  };
}

export function readObjects<Name extends string>(
  { logits, pred_boxes: predictedBoxes }: Tensors,
  image: FittedImage,
  prompts: readonly ObjectPrompt<Name>[],
): DetectedObject<Name>[] {
  const found: { name: Name | null; score: number; box: Box }[] = [];
  const placeCount = logits.dims[1];
  for (let place = 0; place < placeCount; place++) {
    const [centerX, centerY, width, height] = Array.from(
      predictedBoxes.data.subarray(place * 4, place * 4 + 4),
      Number,
    );
    const box = toImageBox({ centerX, centerY, width, height }, image);
    // 사진이 없는 여백에서만 찾은 것은 버린다.
    if (box.width === 0 || box.height === 0) {
      continue;
    }
    const start = place * prompts.length;
    const values = Array.from(
      logits.data.subarray(start, start + prompts.length),
      Number,
    );
    const best = Math.max(...values);
    const score = 1 / (1 + Math.exp(-best));
    const { name, minScore } = prompts[values.indexOf(best)];
    if (score >= minScore) {
      found.push({ name, score, box });
    }
  }
  // 책 위의 휴대폰처럼 이름이 다르면 겹쳐도 둘 다 남긴다.
  return removeOverlaps(
    found,
    MAX_OVERLAP,
    (kept, candidate) => kept.name === null || kept.name === candidate.name,
  ).flatMap(({ name, score, box }) =>
    name === null ? [] : [{ name, score, box }],
  );
}

interface CenteredBox {
  readonly centerX: number;
  readonly centerY: number;
  readonly width: number;
  readonly height: number;
}

/** 모델은 여백까지 채운 정사각형을 1로 본다. 사진만 1로 보도록 바꾼다. */
function toImageBox(
  { centerX, centerY, width, height }: CenteredBox,
  image: FittedImage,
): Box {
  const scaleX = OBJECT_IMAGE_SIZE / image.width;
  const scaleY = OBJECT_IMAGE_SIZE / image.height;
  const left = clampToRatio((centerX - width / 2) * scaleX);
  const top = clampToRatio((centerY - height / 2) * scaleY);
  return {
    x: left,
    y: top,
    width: clampToRatio((centerX + width / 2) * scaleX) - left,
    height: clampToRatio((centerY + height / 2) * scaleY) - top,
  };
}
