import {
  deskItemSchema,
  type PhotoCheck,
  type PhotoKind,
  type ProctoringPhotos,
} from '@project-c/contracts';
import { expect, test } from 'vitest';
import { describeNextStep } from '../../attempt/desk-guide';
import {
  hasFinishedDesk,
  hasFinishedPlacement,
  pickPlacementParts,
  shouldRetakePlacement,
} from './preparation-progress';

const createdAt = '2026-12-26T09:00:00.000Z';
const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const createCheck = (changes: Partial<PhotoCheck> = {}): PhotoCheck => ({
  status: 'done',
  objects: [],
  ...changes,
});

function createPhoto(
  kind: PhotoKind,
  { isAccepted = false, check = null as PhotoCheck | null } = {},
): ProctoringPhotos['photos'][number] {
  const acceptedAt = isAccepted ? createdAt : null;
  return {
    id: `id-${kind}`,
    kind,
    createdAt,
    acceptedAt,
    check,
    faceMatch: null,
  };
}

const createFound = (
  photos: ProctoringPhotos['photos'],
  clearedItems: ProctoringPhotos['clearedItems'] = [...deskItemSchema.options],
): ProctoringPhotos => ({
  sessionId: 'session',
  files: { status: 'kept', expiresAt: createdAt },
  photos,
  clearedItems,
});

test('체크리스트, 주변 영상, 확인한 책상 사진이 모두 있어야 책상 정리를 마친 것이다', () => {
  const clip = createPhoto('surroundings');
  const desk = createPhoto('desk', { isAccepted: true });

  expect(hasFinishedDesk(createFound([clip, desk]))).toBe(true);
  expect(hasFinishedDesk(null)).toBe(false);
  expect(hasFinishedDesk(createFound([desk]))).toBe(false);
  expect(hasFinishedDesk(createFound([clip, createPhoto('desk')]))).toBe(false);
  expect(hasFinishedDesk(createFound([clip, desk], ['phone', 'book']))).toBe(
    false,
  );
  expect(hasFinishedPlacement(createFound([createPhoto('placement')]))).toBe(
    false,
  );
});

test('컴퓨터는 휴대폰에서 다음에 할 일을 차례로 알린다', () => {
  const clip = createPhoto('surroundings');
  const withCheck = (check: PhotoCheck) =>
    describeNextStep(createFound([clip, createPhoto('desk', { check })]));
  const object = {
    name: 'object',
    score: 0.6,
    box,
    isDismissed: false,
  } as const;

  expect(describeNextStep(createFound([], ['phone']))).toContain('하나씩');
  expect(describeNextStep(createFound([]))).toContain('주변');
  expect(describeNextStep(createFound([clip]))).toContain('책상 사진');
  expect(withCheck(createCheck({ objects: [object, object] }))).toContain(
    '물건 2개를 찾았습니다',
  );
  // 새로고침한 휴대폰에는 결과 화면이 없으므로, 결과 화면에만 있는 버튼을 누르라고 하지 않는다.
  const uploaded = withCheck(createCheck({ status: 'unavailable' }));
  expect(uploaded).toContain('다시 찍어');
  expect(uploaded).not.toContain('다음으로');
});

test('배치 사진에서는 점수가 높은 것을 하나씩만 고른다', () => {
  const objects = (
    [
      ['hand', 0.4],
      ['monitor', 0.3],
      ['hand', 0.2],
    ] as const
  ).map(([name, score]) => ({ name, score, box, isDismissed: false }));

  const parts = pickPlacementParts({ objects });

  expect(parts.map(({ name, score }) => [name, score])).toEqual([
    ['monitor', 0.3],
    ['hand', 0.4],
  ]);
});

test('배치에서 모니터나 상반신을 찾지 못하면 다시 찍기를 권하고, 확인하지 못했으면 권하지 않는다', () => {
  const createObjects = (...names: ('monitor' | 'person' | 'hand')[]) =>
    names.map((name) => ({ name, score: 0.5, box, isDismissed: false }));
  const shouldRetake = (...names: ('monitor' | 'person' | 'hand')[]) =>
    shouldRetakePlacement(createCheck({ objects: createObjects(...names) }));

  // 손은 자동으로 찾지 않으므로 없어도 권하지 않는다.
  expect(shouldRetake('monitor', 'person')).toBe(false);
  expect(shouldRetake('monitor', 'person', 'hand')).toBe(false);
  expect(shouldRetake('monitor', 'monitor')).toBe(true);
  expect(shouldRetake('person', 'hand')).toBe(true);
  expect(shouldRetakePlacement(createCheck({ status: 'unavailable' }))).toBe(
    false,
  );
});
