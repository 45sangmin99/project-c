import { expect, test } from 'vitest';
import {
  findCardFrame,
  findMaskedPixels,
  ID_CARD_LAYOUTS,
  type IdCardKind,
  type Rect,
  type Shift,
} from './id-card-layout';

/** 카드의 가로와 세로를 1로 본 [왼쪽, 위, 오른쪽, 아래] */
type Box = readonly [number, number, number, number];

interface Specimen {
  readonly name: string;
  readonly kind: IdCardKind;
  readonly hidden: Readonly<Record<string, Box>>;
  readonly visible: Readonly<Record<'이름' | '생년월일' | '얼굴', Box>>;
  /** 줄 사이가 좁아 이름이 함께 가려지는 비율. 나머지는 보인다. */
  readonly hiddenNameRatio: number;
}

/** 공개된 견본에서 글자가 있는 자리를 잰 값 */
const SPECIMENS: readonly Specimen[] = [
  {
    name: '2019년까지의 주민등록증',
    kind: 'resident',
    hiddenNameRatio: 0.02,
    hidden: {
      '주민등록번호 뒷부분': [0.302, 0.394, 0.492, 0.45],
      주소: [0.085, 0.515, 0.54, 0.7],
      발급일: [0.37, 0.764, 0.61, 0.812],
      발급기관: [0.25, 0.83, 0.68, 0.9],
      직인: [0.71, 0.71, 0.845, 0.92],
    },
    visible: {
      이름: [0.13, 0.26, 0.46, 0.335],
      생년월일: [0.102, 0.398, 0.261, 0.448],
      얼굴: [0.66, 0.1, 0.92, 0.6],
    },
  },
  {
    name: '2020년부터의 주민등록증',
    kind: 'resident',
    hiddenNameRatio: 0.15,
    hidden: {
      '주민등록번호 뒷부분': [0.302, 0.402, 0.488, 0.454],
      주소: [0.078, 0.518, 0.53, 0.734],
      발급일: [0.35, 0.768, 0.57, 0.823],
      발급기관: [0.24, 0.835, 0.685, 0.91],
      직인: [0.712, 0.756, 0.837, 0.951],
    },
    visible: {
      이름: [0.115, 0.274, 0.47, 0.348],
      생년월일: [0.105, 0.403, 0.259, 0.452],
      얼굴: [0.66, 0.1, 0.92, 0.6],
    },
  },
  {
    name: '운전면허증',
    kind: 'driver',
    hiddenNameRatio: 0.45,
    hidden: {
      면허번호: [0.393, 0.173, 0.873, 0.243],
      '주민등록번호 뒷부분': [0.544, 0.341, 0.702, 0.4],
      주소: [0.385, 0.416, 0.78, 0.534],
      암호일련번호: [0.834, 0.732, 0.98, 0.786],
      발급일: [0.363, 0.912, 0.577, 0.976],
      발급기관: [0.587, 0.912, 0.985, 0.976],
      직인: [0.885, 0.817, 0.988, 0.97],
    },
    visible: {
      이름: [0.388, 0.273, 0.504, 0.33],
      생년월일: [0.386, 0.341, 0.529, 0.4],
      얼굴: [0.08, 0.3, 0.33, 0.8],
    },
  },
];

const IMAGE = { width: 1000, height: 628 };

function isMasked(masks: readonly Rect[], x: number, y: number): boolean {
  return masks.some(
    (mask) =>
      x >= mask.x &&
      x < mask.x + mask.width &&
      y >= mask.y &&
      y < mask.y + mask.height,
  );
}

/** 글자가 있는 자리의 픽셀 가운데 칠한 비율 */
function measureCoverage(
  kind: IdCardKind,
  [left, top, right, bottom]: Box,
  shift: Shift | null = null,
): number {
  const masks = findMaskedPixels({ kind, shift }, IMAGE);
  let maskedCount = 0;
  let count = 0;
  const endX = right * IMAGE.width;
  const endY = bottom * IMAGE.height;
  for (let y = Math.floor(top * IMAGE.height); y < endY; y += 1) {
    for (let x = Math.floor(left * IMAGE.width); x < endX; x += 1) {
      count += 1;
      maskedCount += isMasked(masks, x, y) ? 1 : 0;
    }
  }
  return maskedCount / count;
}

test.each(SPECIMENS)('$name: 개인정보를 모두 가린다', (specimen) => {
  for (const [name, box] of Object.entries(specimen.hidden)) {
    expect([name, measureCoverage(specimen.kind, box)]).toEqual([name, 1]);
  }
});

test.each(SPECIMENS)(
  '$name: 틀에 맞춰 찍으면 이름과 얼굴이 보인다',
  ({ kind, visible, hiddenNameRatio }) => {
    expect(measureCoverage(kind, visible.얼굴)).toBe(0);
    expect(measureCoverage(kind, visible.이름)).toBeLessThanOrEqual(
      hiddenNameRatio,
    );
  },
);

test.each(SPECIMENS)(
  '$name: 카드가 틀에서 어느 쪽으로 5% 벗어나도 모두 가린다',
  ({ kind, hidden }) => {
    const shifts = [-0.05, 0, 0.05];
    for (const [name, [left, top, right, bottom]] of Object.entries(hidden)) {
      for (const dx of shifts) {
        for (const dy of shifts) {
          // 틀 밖으로 나간 부분은 찍히지 않는다.
          const moved: Box = [
            left + dx,
            Math.max(0, top + dy),
            Math.min(1, right + dx),
            Math.min(1, bottom + dy),
          ];
          const coverage = measureCoverage(kind, moved);
          expect({ name, dx, dy, coverage }).toEqual({
            name,
            dx,
            dy,
            coverage: 1,
          });
        }
      }
    }
  },
);

test.each(SPECIMENS)(
  '$name: 주민등록번호 줄을 찾으면 생년월일과 이름은 남기고 나머지를 모두 가린다',
  ({ kind, hidden, visible }) => {
    const shifts = [-0.05, 0, 0.05];
    for (const x of shifts) {
      for (const y of shifts) {
        const measure = ([left, top, right, bottom]: Box) =>
          measureCoverage(
            kind,
            [
              left + x,
              Math.max(0, top + y),
              Math.min(1, right + x),
              Math.min(1, bottom + y),
            ],
            { x, y },
          );
        for (const [name, box] of Object.entries(hidden)) {
          expect({ name, x, y, coverage: measure(box) }).toEqual({
            name,
            x,
            y,
            coverage: 1,
          });
        }
        expect(measure(visible.이름)).toBe(0);
        expect(measure(visible.생년월일)).toBe(0);
      }
    }
  },
);

test('가려야 할 정보마다 가리는 자리가 있다', () => {
  for (const { hidden, masks, exactMasks } of Object.values(ID_CARD_LAYOUTS)) {
    for (const areas of [masks, exactMasks]) {
      const labels = areas.flatMap(({ label }) => label.split(', '));
      expect([...labels].sort()).toEqual([...hidden].sort());
    }
  }
});

test('세워 들어도 눕혀 들어도 카드의 틀이 카메라 화면 안에 들어온다', () => {
  for (const camera of [
    { width: 1080, height: 1920 },
    { width: 1920, height: 1080 },
    { width: 640, height: 360 },
  ]) {
    const frame = findCardFrame(camera);
    expect(frame.width / frame.height).toBeCloseTo(86 / 54);
    expect(frame.x).toBeGreaterThan(0);
    expect(frame.y).toBeGreaterThan(0);
    expect(frame.x + frame.width).toBeLessThan(camera.width);
    expect(frame.y + frame.height).toBeLessThan(camera.height);
  }
});
