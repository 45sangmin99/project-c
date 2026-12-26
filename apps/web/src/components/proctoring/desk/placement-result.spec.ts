import type { PhotoCheck } from '@project-c/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { PlacementResult } from './placement-result';

// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('./photo-with-boxes', () => ({ PhotoWithBoxes: () => null }));

const box = { x: 0.1, y: 0.1, width: 0.2, height: 0.2 };

function render(names: PhotoCheck['objects'][number]['name'][]): string {
  const objects = names.map((name) => ({
    name,
    score: 0.7,
    box,
    isDismissed: false,
  }));
  const check: PhotoCheck = { status: 'done', aheadCount: 0, objects };
  const page = renderToStaticMarkup(
    createElement(PlacementResult, { photoUrl: 'photo.jpg', check }),
  );
  return page.replaceAll(/<[^>]*>/g, '|').replaceAll(/[|\s]+/g, ' ');
}

test('손은 찾지 못했다고 하지 않고 직접 확인해 달라고 한다', () => {
  const page = render(['monitor', 'person']);

  expect(page).toContain('모니터 찾음 상반신 찾음 손 직접 확인해 주세요');
  expect(page).toContain('모니터와 상반신을 찾았습니다.');
  expect(page).not.toContain('찾지 못');
});

test('모니터나 상반신을 찾지 못하면 다시 찍는 방법을 알린다', () => {
  const page = render(['monitor']);

  expect(page).toContain('모니터 찾음 상반신 찾지 못함 손 직접 확인해 주세요');
  expect(page).toContain('다시 찍고');
});

test('손을 찾아 저장한 예전 기록도 보여 준다', () => {
  expect(render(['monitor', 'person', 'hand'])).toContain(
    '손 직접 확인해 주세요',
  );
});
