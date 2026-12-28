import { CARD_RATIO, READING_MARGIN } from '../identity/id-card-layout';
import type { Point } from './face-detector';
import type { PixelImage } from './tensors';

// 신분증을 틀에 대충 맞춰 들었을 때 카드의 네 변을 찾는다. 틀의 변마다 그 근처에서 밝기나 색이 길게 바뀌는 선을
// 여러 개 고르고, 네 선이 만든 모양이 신분증과 가장 비슷한 것을 쓴다. 모델을 쓰지 않아 휴대폰에서도 빠르다.

/** 왼쪽 위, 오른쪽 위, 오른쪽 아래, 왼쪽 아래 꼭짓점. 사진의 가로와 세로를 각각 1로 본 위치다. */
export type CardOutline = readonly [Point, Point, Point, Point];

/** 이 너비로 줄인 사진에서 찾는다. */
export const OUTLINE_IMAGE_WIDTH = 400;

/** 변 하나를 따라 색을 비교하는 곳의 수. 둥근 모서리는 빼고 가운데에서만 본다. */
const SAMPLE_COUNT = 48;
const SAMPLE_START = 0.1;
const SAMPLE_END = 0.9;
/**
 * 선의 바로 양쪽 픽셀이 이만큼 다르면 충분히 뚜렷하다고 본다. 0~255 가운데 몇인지다. 이보다 크게 달라도 점수를
 * 더 주지 않아, 일부만 뚜렷한 선이 이기지 않게 한다. 천천히 어두워지는 그림자는 점수가 낮다.
 */
const FULL_CONTRAST = 40;
/** 변의 길이에 대한 기울기. 약 9도까지 찾는다. */
const MAX_SLOPE = 0.16;
/** 변마다 남길 선의 수 */
const LINE_COUNT = 8;
/** 양 끝의 차이를 더해 이보다 가까우면 같은 선으로 본다. */
const MIN_LINE_GAP = 5;
const MIN_LINE_SCORE = 0.3;
const MIN_OUTLINE_SCORE = 0.5;
/** 비스듬히 찍으면 가로와 세로의 비율, 마주 보는 두 변의 길이가 달라진다. */
const MAX_RATIO_ERROR = 0.06;
const MAX_SIDE_ERROR = 0.12;
/** 비율이 카드와 다를수록 점수를 뺀다. 카드 안의 선이나 책상의 선을 잘못 고르지 않게 한다. */
const RATIO_PENALTY = 2;
/**
 * 가장 좋은 윤곽과 이만큼 넘게 다른데 점수는 비슷한 윤곽이 있으면 고르지 않는다. 잘못 고르면 가릴 자리가 어긋나므로,
 * 놓치더라도 다음 장면에서 다시 찾는다.
 */
const MIN_RIVAL_MOVEMENT = 0.03;
const MIN_SCORE_LEAD = 0.08;

/** 틀의 변과 나란한 방향으로 0과 1인 두 곳에서, 변이 틀에서 벗어난 픽셀 */
interface Line {
  readonly start: number;
  readonly end: number;
  readonly score: number;
}

interface Side {
  readonly isVertical: boolean;
  /** 이 변이 있어야 할 자리. 왼쪽과 오른쪽 변은 x, 위와 아래 변은 y다. */
  readonly position: number;
  /** 변과 나란한 방향으로 틀이 시작하고 끝나는 자리 */
  readonly from: number;
  readonly to: number;
}

/** 신분증이 보이지 않거나 틀에서 많이 벗어났으면 null이다. */
export function findCardOutline(image: PixelImage): CardOutline | null {
  const { width, height } = image;
  const margin = (width * READING_MARGIN) / (1 + 2 * READING_MARGIN);
  const right = width - margin;
  const bottom = height - margin;
  const reach = Math.floor(margin) - 2;
  const [left, top, rightSide, bottomSide] = [
    { isVertical: true, position: margin, from: margin, to: bottom },
    { isVertical: false, position: margin, from: margin, to: right },
    { isVertical: true, position: right, from: margin, to: bottom },
    { isVertical: false, position: bottom, from: margin, to: right },
  ].map((side: Side) =>
    findLines(image, side, reach).map((line) => ({ side, line })),
  );
  const candidates: Candidate[] = [];
  for (const l of left) {
    for (const r of rightSide) {
      for (const t of top) {
        for (const b of bottomSide) {
          const corners: CardOutline = [
            cross(l, t),
            cross(r, t),
            cross(r, b),
            cross(l, b),
          ];
          const ratioError = measureRatioError(corners);
          const score =
            (l.line.score + r.line.score + t.line.score + b.line.score) / 4 -
            ratioError * RATIO_PENALTY;
          if (ratioError <= MAX_RATIO_ERROR && score >= MIN_OUTLINE_SCORE) {
            candidates.push({ score, corners });
          }
        }
      }
    }
  }
  const best = pickClearWinner(candidates, width * MIN_RIVAL_MOVEMENT);
  if (!best) {
    return null;
  }
  const [a, b, c, d] = best.corners;
  const toRatio = ({ x, y }: Point) => ({ x: x / width, y: y / height });
  return [toRatio(a), toRatio(b), toRatio(c), toRatio(d)];
}

interface Candidate {
  readonly score: number;
  readonly corners: CardOutline;
}

function pickClearWinner(
  candidates: readonly Candidate[],
  minMovement: number,
): Candidate | null {
  const [best, ...others] = [...candidates].sort((a, b) => b.score - a.score);
  if (!best) {
    return null;
  }
  const hasRival = others.some(
    ({ score, corners }) =>
      best.score - score < MIN_SCORE_LEAD &&
      measureMovement(best.corners, corners) > minMovement,
  );
  return hasRival ? null : best;
}

/** 두 윤곽의 꼭짓점이 가장 많이 벌어진 거리 */
export function measureMovement(a: CardOutline, b: CardOutline): number {
  return Math.max(
    ...a.map((corner, index) =>
      Math.hypot(corner.x - b[index].x, corner.y - b[index].y),
    ),
  );
}

function findLines(image: PixelImage, side: Side, reach: number): Line[] {
  const contrasts = readContrasts(image, side, reach);
  const size = 2 * reach + 1;
  const maxShift = (side.to - side.from) * MAX_SLOPE;
  const lines: Line[] = [];
  for (let start = 0; start < size; start++) {
    for (let end = 0; end < size; end++) {
      if (Math.abs(end - start) > maxShift) {
        continue;
      }
      const sums = [0, 0, 0];
      for (let i = 0; i < SAMPLE_COUNT; i++) {
        const offset = Math.round(start + (end - start) * getSampleRatio(i));
        const index = (i * size + offset) * 3;
        sums[0] += contrasts[index];
        sums[1] += contrasts[index + 1];
        sums[2] += contrasts[index + 2];
      }
      const score = Math.max(...sums.map(Math.abs)) / SAMPLE_COUNT;
      if (score >= MIN_LINE_SCORE) {
        lines.push({ start: start - reach, end: end - reach, score });
      }
    }
  }
  const kept: Line[] = [];
  for (const line of lines.sort((a, b) => b.score - a.score)) {
    const isNew = kept.every(
      ({ start, end }) =>
        Math.abs(start - line.start) + Math.abs(end - line.end) >= MIN_LINE_GAP,
    );
    if (isNew) {
      kept.push(line);
      if (kept.length === LINE_COUNT) {
        break;
      }
    }
  }
  return kept;
}

/** 변을 따라 정한 곳마다, 변을 가로지르는 방향으로 빨강, 초록, 파랑이 바뀐 정도(-1~1) */
function readContrasts(
  { data, width }: PixelImage,
  { isVertical, position, from, to }: Side,
  reach: number,
): Float32Array {
  const size = 2 * reach + 1;
  const contrasts = new Float32Array(SAMPLE_COUNT * size * 3);
  const step = (isVertical ? 1 : width) * 4;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const along = Math.round(from + (to - from) * getSampleRatio(i));
    for (let offset = 0; offset < size; offset++) {
      const across = Math.round(position) + offset - reach;
      const pixel = isVertical
        ? (along * width + across) * 4
        : (across * width + along) * 4;
      for (let channel = 0; channel < 3; channel++) {
        const change =
          data[pixel + step + channel] - data[pixel - step + channel];
        contrasts[(i * size + offset) * 3 + channel] = Math.max(
          -1,
          Math.min(1, change / FULL_CONTRAST),
        );
      }
    }
  }
  return contrasts;
}

function getSampleRatio(index: number): number {
  return (
    SAMPLE_START + ((SAMPLE_END - SAMPLE_START) * index) / (SAMPLE_COUNT - 1)
  );
}

interface PlacedLine {
  readonly side: Side;
  readonly line: Line;
}

/** 세로 변과 가로 변이 만나는 점 */
function cross(vertical: PlacedLine, horizontal: PlacedLine): Point {
  const v = toEquation(vertical);
  const h = toEquation(horizontal);
  // x = v.base + v.slope * y, y = h.base + h.slope * x
  const x = (v.base + v.slope * h.base) / (1 - v.slope * h.slope);
  return { x, y: h.base + h.slope * x };
}

function toEquation({ side, line }: PlacedLine): {
  readonly base: number;
  readonly slope: number;
} {
  const slope = (line.end - line.start) / (side.to - side.from);
  return {
    base: Math.round(side.position) + line.start - slope * side.from,
    slope,
  };
}

/** 신분증의 비율과 다른 정도. 마주 보는 변의 길이가 많이 다르면 신분증이 아니다. */
function measureRatioError([a, b, c, d]: CardOutline): number {
  const top = getDistance(a, b);
  const right = getDistance(b, c);
  const bottom = getDistance(d, c);
  const left = getDistance(a, d);
  if (
    Math.abs(top / bottom - 1) > MAX_SIDE_ERROR ||
    Math.abs(left / right - 1) > MAX_SIDE_ERROR
  ) {
    return Infinity;
  }
  return Math.abs((top + bottom) / (left + right) / CARD_RATIO - 1);
}

function getDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
