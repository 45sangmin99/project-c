import type {
  PhotoCheck,
  PhotoKind,
  ProctoringPhotos,
} from '@project-c/contracts';
import { expect, test } from 'vitest';
import { describeNextStep } from '../../attempt/desk-guide';
import { describeClutter } from './clutter-text';
import {
  hasFinishedDesk,
  hasFinishedPlacement,
  hasFinishedSurroundings,
  isPlacementReady,
  listClutter,
  listMissingParts,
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
  deskClearedAt: string | null = createdAt,
): ProctoringPhotos => ({
  sessionId: 'session',
  files: { status: 'kept', expiresAt: createdAt },
  photos,
  deskClearedAt,
});

test('책상을 치웠다고 확인하고 사진의 결과까지 확인해야 책상을 마친 것이다', () => {
  const desk = createPhoto('desk', { isAccepted: true });

  expect(hasFinishedDesk(createFound([desk]))).toBe(true);
  expect(hasFinishedDesk(null)).toBe(false);
  expect(hasFinishedDesk(createFound([createPhoto('desk')]))).toBe(false);
  expect(hasFinishedDesk(createFound([desk], null))).toBe(false);
  expect(hasFinishedPlacement(createFound([createPhoto('placement')]))).toBe(
    false,
  );
});

test('주변 영상은 휴대폰이 결과를 보고 넘어가야 마친 것이다', () => {
  const taken = createPhoto('surroundings');
  const accepted = createPhoto('surroundings', { isAccepted: true });

  expect(hasFinishedSurroundings(createFound([taken]))).toBe(false);
  expect(hasFinishedSurroundings(createFound([accepted]))).toBe(true);
});

const createObjects = (
  ...names: PhotoCheck['objects'][number]['name'][]
): PhotoCheck['objects'] => names.map((name) => ({ name, score: 0.9, box }));

test('모니터와 상반신이 나오고 치울 것이 없을 때만 배치를 다시 찍지 않는다', () => {
  const isReady = (...names: PhotoCheck['objects'][number]['name'][]) =>
    isPlacementReady(createCheck({ objects: createObjects(...names) }));

  expect(isReady('monitor', 'person')).toBe(true);
  expect(isReady('monitor')).toBe(false);
  expect(isReady('monitor', 'person', 'object')).toBe(false);
  // 확인하지 못했으면 막지 않고 담당자가 직접 본다.
  expect(isPlacementReady(createCheck({ status: 'unavailable' }))).toBe(true);
});

test('배치에서 치울 것과 보이지 않는 것을 나눠 알려 준다', () => {
  const check = createCheck({ objects: createObjects('monitor', 'object') });
  const clutter = listClutter(check);

  expect(clutter.map(({ name }) => name)).toEqual(['object']);
  expect(listMissingParts(check)).toEqual(['person']);
  expect(describeClutter(clutter, listMissingParts(check))).toEqual([
    '표시한 물건을 치워 주세요.',
    expect.stringContaining('상반신도 나오게'),
  ]);
});

test('주변에서 찾은 것마다 고치는 방법을 한 번씩만 알린다', () => {
  const texts = describeClutter(
    createObjects('extra-screen', 'extra-screen', 'other-person'),
  );

  expect(texts).toHaveLength(2);
  expect(texts.join(' ')).toContain('천으로 가려');
  expect(texts.join(' ')).toContain('혼자 있는 곳');
});

test('컴퓨터는 휴대폰에서 다음에 할 일을 차례로 알린다', () => {
  const desk = createPhoto('desk', { isAccepted: true });

  expect(describeNextStep(createFound([], null))).toContain('모두 치웠습니다');
  expect(describeNextStep(createFound([]))).toContain('책상 사진');
  expect(describeNextStep(createFound([desk]))).toContain('방을 한 바퀴');
});
