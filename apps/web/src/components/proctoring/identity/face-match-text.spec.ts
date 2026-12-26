import type { FaceMatch, ProctoringPhoto } from '@project-c/contracts';
import { expect, test } from 'vitest';
import {
  describeMatchToApplicant,
  describeMatchToReviewer,
} from './face-match-text';

const createdAt = '2026-12-26T09:00:00.000Z';
const createPhoto = (
  kind: 'face' | 'id-card',
  id: string,
  faceMatch: FaceMatch | null = null,
): ProctoringPhoto => ({
  id,
  kind,
  createdAt,
  acceptedAt: null,
  check: null,
  faceMatch,
});
const review = (faceMatch: FaceMatch | null) =>
  describeMatchToReviewer({
    photos: [
      createPhoto('face', 'face-1'),
      createPhoto('id-card', 'card', faceMatch),
    ],
  });

test('담당자에게 비교한 결과와 유사도를 알린다', () => {
  expect(review({ facePhotoId: 'face-1', similarity: 0.52 })).toBe(
    '자동 비교: 비슷함 (유사도 0.52, 기준 0.36)',
  );
  expect(review({ facePhotoId: 'face-1', similarity: 0.1 })).toContain(
    '다르게 보임',
  );
  expect(review({ facePhotoId: 'face-1', similarity: null })).toContain(
    '얼굴을 찾지 못했습니다',
  );
  expect(review(null)).toContain('비교하지 못했습니다');
});

test('비교한 다음 얼굴 사진을 다시 찍었으면 앞의 결과를 쓰지 않는다', () => {
  const text = review({ facePhotoId: 'face-0', similarity: 0.9 });

  expect(text).toContain('다시 찍어');
  expect(text).not.toContain('0.90');
});

test('얼굴 사진이나 신분증이 없으면 비교하지 않았다고 알린다', () => {
  expect(
    describeMatchToReviewer({ photos: [createPhoto('id-card', 'card')] }),
  ).toContain('비교하지 않았습니다');
});

test('응시자에게는 점수를 알리지 않고, 다르게 보여도 올릴 수 있다고 알린다', () => {
  const describe = (similarity: number | null) =>
    describeMatchToApplicant({ facePhotoId: 'face-1', similarity });

  expect(describe(0.7)).toContain('비슷합니다');
  expect(describe(0.1)).toContain('그대로 올려도 됩니다');
  expect(describe(0.1)).not.toMatch(/\d/);
  expect(describe(null)).toContain('찾지 못했습니다');
  expect(describeMatchToApplicant(null)).toContain('담당자가 직접');
  expect(describeMatchToApplicant(undefined)).toContain('비교하고 있습니다');
});
