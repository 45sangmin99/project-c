import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { IdCardReview } from './id-card-review';

vi.mock('../../ui/button', () => ({
  Button: ({ disabled, children }: { disabled: boolean; children: string }) =>
    createElement('button', { disabled }, children),
}));

test('확인하기 전에는 올릴 수 없고 다시 찍을 수는 있다', () => {
  const page = renderToStaticMarkup(
    createElement(IdCardReview, {
      photo: {} as HTMLCanvasElement,
      kind: 'driver',
      isUploading: false,
      matchMessage: '비교한 결과',
      errorMessage: null,
      leaveButton: null,
      onRetake: () => undefined,
      onConfirm: () => undefined,
    }),
  );

  expect(page).toContain('가려야 할 정보가 모두 가려졌습니다');
  expect(page).toContain('<button disabled="">가린 사진 올리기</button>');
  expect(page).toContain('<button>다시 찍기</button>');
  expect(page).toContain('비교한 결과');
  // 손가락으로 칠하지 못해도 더 가릴 수 있다.
  expect(page).toContain('<button>가린 자리 넓히기</button>');
  expect(page).toContain('거꾸로면 다시 찍어 주세요');
  expect(page).toContain('암호일련번호');
});
