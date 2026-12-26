import type { ProctoringPhotos } from '@project-c/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { DeskReviewContent } from './desk-review';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('./photo-with-boxes', () => ({
  PhotoWithBoxes: ({ src }: { src: string }) => createElement('img', { src }),
}));
vi.mock('../../ui/icon', () => ({ Icon: () => null }));

const createdAt = '2026-12-26T09:00:00.000Z';
const kept = { status: 'kept', expiresAt: '2027-01-09T09:00:00.000Z' } as const;
const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };
const render = (found: ProctoringPhotos) =>
  renderToStaticMarkup(createElement(DeskReviewContent, { found }));

test('담당자에게 체크리스트, 주변 영상, 찾은 물건과 지원자의 답, 배치 사진을 보여 준다', () => {
  const page = render({
    sessionId: 's1',
    files: kept,
    clearedItems: ['phone'],
    photos: [
      {
        id: 'clip',
        kind: 'surroundings',
        createdAt,
        acceptedAt: null,
        check: null,
      },
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        check: {
          status: 'done',
          aheadCount: 0,
          objects: [{ name: 'book', score: 0.53, box, isDismissed: true }],
        },
      },
      {
        id: 'side',
        kind: 'placement',
        createdAt,
        acceptedAt: createdAt,
        check: {
          status: 'done',
          aheadCount: 0,
          objects: [{ name: 'monitor', score: 0.7, box, isDismissed: false }],
        },
      },
    ],
  });

  expect(page.match(/확인함/g)).toHaveLength(1);
  expect(page.match(/확인하지 않음/g)).toHaveLength(5);
  for (const id of ['clip', 'desk', 'side']) {
    expect(page).toContain(
      `src="/api/proctoring/sessions/s1/photos/${id}/image"`,
    );
  }
  expect(page).toContain('‘없는 물건입니다’를 고름');
  expect(page).toContain(
    '찾지 못한 것: 상반신. 손은 자동으로 찾지 않습니다. 지원자는 모두 보인다고',
  );
  expect(page).toContain('자동 확인은 자주 틀립니다');
});

test('배치에서 자동으로 찾은 것과 지원자가 답한 것을 나눠 적는다', () => {
  const describe = (
    names: ('monitor' | 'person' | 'hand')[],
    acceptedAt: string | null = createdAt,
  ) =>
    render({
      sessionId: 's1',
      files: kept,
      clearedItems: [],
      photos: [
        {
          id: 'side',
          kind: 'placement',
          createdAt,
          acceptedAt,
          check: {
            status: 'done',
            aheadCount: 0,
            objects: names.map((name) => ({
              name,
              score: 0.7,
              box,
              isDismissed: false,
            })),
          },
        },
      ],
    });

  expect(describe(['monitor', 'person'])).toContain(
    '자동 확인에서 모니터와 상반신을 찾았습니다. 손은 지원자가 보인다고 확인했습니다.',
  );
  expect(describe(['monitor', 'person'], null)).toContain(
    '찾았습니다. 지원자는 아직 확인하지 않았습니다.',
  );
  // 손도 자동으로 찾던 때의 기록
  expect(describe(['monitor', 'person', 'hand'])).toContain(
    '자동 확인에서 모니터, 상반신, 손을 찾았습니다. 지원자는 모두 보인다고 확인했습니다.',
  );
  expect(describe(['hand', 'monitor'])).toContain(
    '찾지 못한 것: 상반신. 지원자는 모두 보인다고 확인했습니다.',
  );
});

test('모델이 확인하지 못했거나 사진이 없으면 그렇게 적는다', () => {
  const page = render({
    sessionId: 's1',
    files: kept,
    clearedItems: [],
    photos: [
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        check: { status: 'unavailable', aheadCount: 0, objects: [] },
      },
    ],
  });

  expect(page).toContain('자동으로 확인하지 못했습니다');
  expect(page).toContain('올린 영상이 없습니다');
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
    clearedItems: ['phone'],
    photos: [
      {
        id: 'clip',
        kind: 'surroundings',
        createdAt,
        acceptedAt: null,
        check: null,
      },
      {
        id: 'desk',
        kind: 'desk',
        createdAt,
        acceptedAt: createdAt,
        check: {
          status: 'done',
          aheadCount: 0,
          objects: [{ name: 'book', score: 0.53, box, isDismissed: true }],
        },
      },
      {
        id: 'side',
        kind: 'placement',
        createdAt,
        acceptedAt: createdAt,
        check: { status: 'unavailable', aheadCount: 0, objects: [] },
      },
    ],
  });

  expect(page).toContain(
    '2027년 1월 9일에 폐기했습니다. 보관 기간 14일이 지났습니다.',
  );
  expect(page).not.toContain('/image');
  expect(page).not.toContain('직접 봐 주세요');
  expect(page.match(/확인함/g)).toHaveLength(1);
  expect(page).toContain('‘없는 물건입니다’를 고름');
  expect(page).toContain('자동으로 확인하지 못했습니다');
});
