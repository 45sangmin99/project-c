import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { IdCardReview } from './id-card-review';

vi.mock('../../ui/button', () => ({
  Button: ({ disabled, children }: { disabled: boolean; children: string }) =>
    createElement('button', { disabled }, children),
}));
vi.mock('../../ui/more-details', () => ({ MoreDetails: 'details' }));

test('무엇이 가려져야 하는지 보여 주고, 확인했다고 눌러야 올린다', () => {
  const page = renderToStaticMarkup(
    createElement(IdCardReview, {
      photo: {} as HTMLCanvasElement,
      masking: { kind: 'driver', shift: null },
      isPractice: false,
      isUploading: false,
      matchMessage: '비교한 결과',
      errorMessage: null,
      extraButtons: null,
      onRetake: () => undefined,
      onConfirm: () => undefined,
    }),
  );

  expect(page).toContain('운전면허증에 맞춰 가렸습니다');
  expect(page).toContain('<button>모두 가려졌습니다. 올리기</button>');
  expect(page).toContain('<button>다시 찍기</button>');
  expect(page).toContain('비교한 결과');
  // 손가락으로 칠하지 못해도 더 가릴 수 있다.
  expect(page).toContain('<button>가린 자리 넓히기</button>');
  expect(page).toContain('다른 신분증이면 다시 찍어');
  expect(page).toContain('암호일련번호');
  // 줄을 찾지 못했을 때만 생년월일까지 가린 까닭을 알린다.
  expect(page).toContain('생년월일까지 넓게 가렸습니다');
});
