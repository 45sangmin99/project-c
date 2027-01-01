import type { IdCardKind, Shift } from '../identity/id-card-layout';
import type { PixelImage } from './tensors';

// 신분증에서 주민등록번호 줄을 찾는다. 글자를 읽지 않고, 숫자 여섯 개, 줄표, 숫자 일곱 개가 놓인 모양만 본다.
// 카드의 변을 찾은 자리나 인쇄된 자리가 조금 어긋나도, 생년월일은 남기고 뒷자리만 가릴 수 있다.

/** 견본에서 잰 주민등록번호 줄. 카드의 가로와 세로를 1로 본 값이다. */
interface NumberLine {
  /** 줄표의 한가운데 */
  readonly x: number;
  readonly y: number;
  /** 숫자의 높이 */
  readonly height: number;
  /** 이웃한 숫자의 한가운데 사이 */
  readonly pitch: number;
  /** 줄표와 양옆 숫자의 한가운데 사이 */
  readonly dashGap: number;
}

const NUMBER_LINES: Readonly<Record<IdCardKind, NumberLine>> = {
  resident: {
    x: 0.282,
    y: 0.425,
    height: 0.052,
    pitch: 0.0287,
    dashGap: 0.0287,
  },
  driver: { x: 0.5355, y: 0.37, height: 0.058, pitch: 0.023, dashGap: 0.019 },
};

const FRONT_COUNT = 6;
const BACK_COUNT = 7;
/** 이 너비로 줄여서 찾는다. */
const SEARCH_WIDTH = 480;
/** 견본의 자리에서 이만큼 벗어난 곳까지 찾는다. 카드의 가로와 세로에 대한 비율이다. */
const MAX_SHIFT = 0.07;
const SCALES = [0.96, 0.98, 1, 1.02, 1.04];
/** 바탕의 밝기를 구할 때 보는 범위. 카드 너비에 대한 비율이다. */
const BACKGROUND_REACH = 0.03;

/** 모양이 이만큼 맞아야 줄을 찾은 것으로 본다. 완전히 맞으면 1에 가깝다. */
const MIN_SCORE = 0.2;
/** 다른 자리의 점수보다 이만큼은 높아야 한다. 숫자 한 칸을 잘못 짚으면 뒷자리가 드러난다. */
const MIN_LEAD = 0.06;
/** 글자가 바탕보다 이만큼은 어두워야 한다. 0~255 가운데 몇인지다. */
const MIN_INK = 12;

/**
 * 반듯하게 편 카드에서 주민등록번호 줄이 견본의 자리에서 얼마나 벗어났는지 찾는다. 흐리거나 빛에 가려 확실하지
 * 않으면 null이다. 이때는 자리를 믿지 말고 넓게 가려야 한다.
 */
export function findNumberShift(
  card: PixelImage,
  kind: IdCardKind,
): Shift | null {
  const line = NUMBER_LINES[kind];
  const ink = measureInk(card, line);
  if (!ink) {
    return null;
  }
  const { width, height } = ink;
  const reachX = Math.round(MAX_SHIFT * width);
  const reachY = Math.round(MAX_SHIFT * height);
  const places: { x: number; y: number; score: number }[] = [];
  for (let y = -reachY; y <= reachY; y++) {
    for (let x = -reachX; x <= reachX; x++) {
      const score = Math.max(
        ...SCALES.map((scale) => scoreLine(ink, line, { x, y, scale })),
      );
      places.push({ x, y, score });
    }
  }
  const best = places.reduce((a, b) => (b.score > a.score ? b : a));
  const hasRival = places.some(
    ({ x, y, score }) =>
      best.score - score < MIN_LEAD &&
      (Math.abs(x - best.x) > (line.pitch * width) / 2 ||
        Math.abs(y - best.y) > (line.height * height) / 2),
  );
  // 찾는 범위의 끝이 가장 나으면 진짜 줄은 범위 밖에 있다.
  const isAtEdge = Math.abs(best.x) === reachX || Math.abs(best.y) === reachY;
  return best.score < MIN_SCORE || hasRival || isAtEdge
    ? null
    : { x: best.x / width, y: best.y / height };
}

/** 글자처럼 둘레보다 어두운 정도(0~1)를 왼쪽 위부터 더한 표. 네모 안의 평균을 바로 구할 수 있다. */
interface InkTable {
  readonly sums: Float64Array;
  readonly width: number;
  readonly height: number;
}

function averageBox(
  { sums, width, height }: InkTable,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number {
  const clampX = (x: number) => Math.min(width, Math.max(0, Math.round(x)));
  const clampY = (y: number) => Math.min(height, Math.max(0, Math.round(y)));
  const [x1, x2] = [clampX(left), clampX(right)];
  const [y1, y2] = [clampY(top), clampY(bottom)];
  const area = (x2 - x1) * (y2 - y1);
  const size = width + 1;
  return area <= 0
    ? 0
    : (sums[y2 * size + x2] -
        sums[y1 * size + x2] -
        sums[y2 * size + x1] +
        sums[y1 * size + x1]) /
        area;
}

function buildTable(
  values: Float32Array,
  width: number,
  height: number,
): InkTable {
  const size = width + 1;
  const sums = new Float64Array(size * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += values[y * width + x];
      sums[(y + 1) * size + x + 1] = sums[y * size + x + 1] + row;
    }
  }
  return { sums, width, height };
}

function measureInk(image: PixelImage, line: NumberLine): InkTable | null {
  const width = Math.min(SEARCH_WIDTH, image.width);
  const height = Math.round((width * image.height) / image.width);
  const brightness = shrinkBrightness(image, width, height);
  const bright = buildTable(brightness, width, height);
  const reach = Math.round(BACKGROUND_REACH * width);
  const ink = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const around = averageBox(
        bright,
        x - reach,
        y - reach,
        x + reach + 1,
        y + reach + 1,
      );
      ink[y * width + x] = Math.max(0, around - brightness[y * width + x]);
    }
  }
  // 줄이 있을 만한 곳에서 가장 진한 글자를 1로 맞춘다.
  const span = line.pitch * FRONT_COUNT + line.dashGap;
  const samples: number[] = [];
  const endX = (line.x + span) * width;
  const endY = (line.y + MAX_SHIFT) * height;
  for (let y = Math.floor((line.y - MAX_SHIFT) * height); y < endY; y++) {
    for (let x = Math.floor((line.x - span) * width); x < endX; x++) {
      samples.push(ink[y * width + x]);
    }
  }
  samples.sort((a, b) => a - b);
  const full = samples[Math.floor(samples.length * 0.95)] ?? 0;
  if (full < MIN_INK) {
    return null;
  }
  return buildTable(
    ink.map((value) => Math.min(1, value / full)),
    width,
    height,
  );
}

/** 색이 있는 무늬보다 검은 글자가 뚜렷하도록, 세 색 가운데 가장 밝은 값을 쓴다. */
function shrinkBrightness(
  { data, width, height }: PixelImage,
  toWidth: number,
  toHeight: number,
): Float32Array {
  const result = new Float32Array(toWidth * toHeight);
  for (let y = 0; y < toHeight; y++) {
    const top = Math.floor((y * height) / toHeight);
    const bottom = Math.max(top + 1, Math.floor(((y + 1) * height) / toHeight));
    for (let x = 0; x < toWidth; x++) {
      const left = Math.floor((x * width) / toWidth);
      const right = Math.max(left + 1, Math.floor(((x + 1) * width) / toWidth));
      let sum = 0;
      for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
          const pixel = (row * width + column) * 4;
          sum += Math.max(data[pixel], data[pixel + 1], data[pixel + 2]);
        }
      }
      result[y * toWidth + x] = sum / ((bottom - top) * (right - left));
    }
  }
  return result;
}

/** 견본의 자리에서 옮긴 픽셀과, 견본에 대한 크기 */
interface Placement extends Shift {
  readonly scale: number;
}

function scoreLine(
  ink: InkTable,
  line: NumberLine,
  { x, y, scale }: Placement,
): number {
  const centerX = line.x * ink.width + x;
  const centerY = line.y * ink.height + y;
  const pitch = line.pitch * ink.width * scale;
  const dashGap = line.dashGap * ink.width * scale;
  const half = (line.height * ink.height * scale) / 2;
  const reach = pitch * 0.4;
  /** 숫자는 위와 아래에 모두 획이 있고, 줄표와 빈 자리에는 없다. */
  const readCell = (cellX: number): number => {
    const [from, to] = [cellX - reach, cellX + reach];
    return Math.min(
      averageBox(ink, from, centerY - half, to, centerY - half / 3),
      averageBox(ink, from, centerY + half / 3, to, centerY + half),
    );
  };
  let digits = 0;
  for (let i = 0; i < FRONT_COUNT; i++) {
    digits += readCell(centerX - dashGap - i * pitch);
  }
  for (let i = 0; i < BACK_COUNT; i++) {
    digits += readCell(centerX + dashGap + i * pitch);
  }
  const left = centerX - dashGap - (FRONT_COUNT - 0.5) * pitch;
  const right = centerX + dashGap + (BACK_COUNT - 0.5) * pitch;
  const dash = readCell(centerX);
  const ends = (readCell(left - pitch / 2) + readCell(right + pitch / 2)) / 2;
  const gap = Math.max(1, half * 0.35);
  const outside =
    (averageBox(ink, left, centerY - half - gap, right, centerY - half) +
      averageBox(ink, left, centerY + half, right, centerY + half + gap)) /
    2;
  return (
    digits / (FRONT_COUNT + BACK_COUNT) -
    0.35 * dash -
    0.35 * ends -
    0.5 * outside
  );
}
