import type { ProctoringPhotos } from '@project-c/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { DeskReviewContent } from './desk-review';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('./object-boxes', () => ({ ObjectBoxes: () => null }));
vi.mock('../../ui/more-details', () => ({ MoreDetails: 'details' }));
vi.mock('./photo-with-boxes', () => ({
  PhotoWithBoxes: ({ src }: { src: string }) => createElement('img', { src }),
}));

const createdAt = '2026-12-26T09:00:00.000Z';
const kept = { status: 'kept', expiresAt: '2027-01-09T09:00:00.000Z' } as const;
const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const render = (found: ProctoringPhotos) =>
  renderToStaticMarkup(createElement(DeskReviewContent, { found }));

test('담당자에게 책상을 치웠다는 확인, 남은 물건, 주변 영상, 배치 사진을 보여 준다', () => {
  const page = render({
    sessionId: 's1',
    files: kept,
    deskClearedAt: createdAt,
    photos: [
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: {
          status: 'done',
          objects: [{ name: 'object', score: 0.53, box }],
        },
      },
      {
        id: 'room',
        kind: 'surroundings',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: {
          status: 'done',
          objects: [
            { name: 'other-person', score: 0.8, atMs: 3750, box },
            { name: 'object', score: 0.4, atMs: 3750, box },
            { name: 'object', score: 0.4, atMs: 10_000, box },
          ],
        },
      },
      {
        id: 'side',
        kind: 'placement',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: {
          status: 'done',
          objects: [{ name: 'monitor', score: 0.7, box }],
        },
      },
    ],
  });

  expect(page).toContain('모두 치웠다고 확인했습니다');
  for (const id of ['desk', 'room', 'side']) {
    expect(page).toContain(
      `src="/api/proctoring/sessions/s1/photos/${id}/image"`,
    );
  }
  expect(page).toContain('치우지 않은 것으로 보임: 물건 1개');
  // 주변 영상에서는 찾은 때마다 무엇이 몇 개인지 적는다.
  expect(page).toContain('4초</span>다른 사람 1, 물건 1');
  expect(page).toContain('10초</span>물건 1');
  expect(page).toContain('다른 사람, 물건 (장면 2개)');
  expect(page).toContain('찾지 못한 것: 상반신. 손은 자동으로 찾지 않으니');
  expect(page).toContain('있는 물건을 놓칠 수 있습니다');
});

test('모델이 확인하지 못했거나 사진이 없으면 그렇게 적는다', () => {
  const page = render({
    sessionId: 's1',
    files: kept,
    deskClearedAt: null,
    photos: [
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: { status: 'unavailable', objects: [] },
      },
    ],
  });

  expect(page).toContain('자동으로 확인하지 못했습니다');
  expect(page).toContain('치웠다고 확인하지 않았습니다');
  expect(page).toContain('올린 사진이 없습니다');
});

test('폐기한 뒤에는 언제 왜 폐기했는지와 확인한 결과만 보여 준다', () => {
  const page = render({
    sessionId: 's1',
    files: {
      status: 'deleted',
      reason: 'expired',
      deletedAt: '2027-01-09T09:00:00.000Z',
    },
    deskClearedAt: createdAt,
    photos: [
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: {
          status: 'done',
          objects: [{ name: 'book', score: 0.53, box }],
        },
      },
      {
        id: 'side',
        kind: 'placement',
        createdAt,
        acceptedAt: createdAt,
        faceMatch: null,
        check: { status: 'unavailable', objects: [] },
      },
    ],
  });

  expect(page).toContain(
    '2027년 1월 9일에 폐기했습니다. 보관 기간 14일이 지났습니다.',
  );
  expect(page).not.toContain('/image');
  expect(page).not.toContain('직접 봐 주세요');
  expect(page).toContain('모두 치웠다고 확인했습니다');
  expect(page).toContain('자동으로 확인하지 못했습니다');
});
