import { type DeskItem, deskItemSchema } from '@project-c/contracts';
import embeddings from './desk-text-embeddings.json' with { type: 'json' };
import type { TextEmbedding } from './object-classifier.js';
import type { ObjectClasses } from './object-detector.js';

// 시험 전에 치워야 하는 물건을 찾는 데 쓰는 값. 이 값들로 정확도를 쟀으므로 하나라도 바꾸면 다시 잰다.

/** Objects365의 번호. 메모지는 Notepaper, 이어폰은 earphone과 Head Phone이다. */
export const deskClasses: ObjectClasses<DeskItem> = [
  { name: 'phone', classIds: [62] },
  { name: 'book', classIds: [19] },
  { name: 'sticky-note', classIds: [282] },
  { name: 'earphones', classIds: [208, 126] },
  { name: 'smartwatch', classIds: [43] },
  { name: 'tablet', classIds: [244] },
];

/** D-FINE이 이 점수부터 후보로 고른다. 낮게 두고 넉넉히 고른 다음 SigLIP2로 거른다. */
export const MIN_CANDIDATE_SCORE = 0.12;

/**
 * 후보가 많으면 D-FINE의 점수가 높은 것부터 이만큼만 다시 본다. 물건이 많은 책상에서도 시간과 메모리가 늘지 않고,
 * 잘못 찾는 일도 줄어든다.
 */
export const MAX_CANDIDATES = 20;

/** SigLIP2가 그 물건일 확률을 이만큼부터 매기면 찾은 것으로 본다. */
export const MIN_DESK_SCORE = 0.4;

/**
 * 자른 사진과 견줄 문구. 찾는 물건의 문구 16개와, 그 물건으로 착각하기 쉬운 다른 물건의 문구 35개다.
 *
 * 글자 쪽 모델은 서버에 두지 않고 미리 계산한 값만 desk-text-embeddings.json에 둔다. 파일에 적은 model을
 * transformers로 불러, template에 문구를 넣고 64토큰으로 채워 get_text_features로 계산한 다음 길이를 1로 맞췄다.
 * embeddings는 그 float32(리틀 엔디언)를 texts의 순서대로 이어 base64로 적은 것이고, scale은 logit_scale의
 * 지수 값이다. 문구를 바꾸면 이 값도 모두 다시 계산해야 한다.
 */
export const deskTexts: readonly TextEmbedding<DeskItem>[] = readTexts();
export const DESK_TEXT_SCALE = embeddings.scale;

function readTexts(): TextEmbedding<DeskItem>[] {
  const bytes = Buffer.from(embeddings.embeddings, 'base64');
  const length =
    bytes.length / Float32Array.BYTES_PER_ELEMENT / embeddings.texts.length;
  return embeddings.texts.map(({ object }, row) => ({
    name: deskItemSchema.nullable().parse(object),
    vector: Float32Array.from({ length }, (_, column) =>
      bytes.readFloatLE(
        (row * length + column) * Float32Array.BYTES_PER_ELEMENT,
      ),
    ),
  }));
}
