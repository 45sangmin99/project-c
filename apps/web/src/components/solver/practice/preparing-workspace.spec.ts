import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { PreparingSteps } from './preparing-workspace';

function render(
  props: Partial<Parameters<typeof PreparingSteps>[0]> = {},
): string {
  return renderToStaticMarkup(
    createElement(PreparingSteps, {
      stage: 'placing',
      seconds: 5,
      isResuming: false,
      isTimeRunning: false,
      ...props,
    }),
  );
}

test('마친 단계, 하는 단계, 남은 단계를 나눠 보여 준다', () => {
  const page = render({ stage: 'downloading', seconds: 14 });

  expect(page).toContain('자리를 잡았어요');
  expect(page).toContain('도구를 내려받고 있어요');
  expect(page).toContain('시작한 지 14초');
  expect(page).toContain('작업 공간 연결');
  expect(page.match(/aria-current="step"/g)).toHaveLength(1);
});

test('평소보다 늦어지면 알리고, 새 응시면 언제 취소되는지도 알린다', () => {
  expect(render({ seconds: 44 })).toContain('보통 25초쯤');
  const slow = render({ seconds: 45 });
  expect(slow).toContain('평소보다 오래');
  expect(slow).toContain('3분이 지나도');
  expect(render({ seconds: 45, isResuming: true })).not.toContain('3분이');
});

test('체험은 처음 준비할 때만 시간이 차감되지 않고 복귀 중에는 계속 흐른다', () => {
  const page = render({ isTrial: true });
  expect(page).toContain('Pi에 연결');
  expect(page).toContain('풀이 시간은 흐르지 않아요');
  expect(page).not.toContain('도구를 선택해 주세요');
  expect(
    render({ isTrial: true, isResuming: true, isTimeRunning: true }),
  ).toContain('풀이 시간은 계속 흐르고 있어요');
});
test('풀던 응시를 다시 열 때 시간이 흐르고 있으면 그렇게 알린다', () => {
  expect(render()).toContain('풀이 시간은 흐르지 않아요');
  const resumed = render({ isResuming: true, isTimeRunning: true });
  expect(resumed).toContain('풀이 시간은 계속 흐르고 있어요');
  expect(resumed).toContain('풀이를 재개해 주세요');
});
