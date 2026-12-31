import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ExampleReport } from './example-report';

it('회차별 역량과 추이를 보여 주고 라온 해설과 리뷰 진입은 한 번만 표시한다', () => {
  const entries = [1, 2].map((round) => ({
    round,
    marks: [],
    focus: undefined,
    href: '/review?round=' + round,
    scores: { 기술: 40 + round, 의도: 50, 인지: 60 },
    label: '평가 완료',
    summary: '동시 신청을 확인했어요.',
    next: '학점 제한을 확인해 보세요.',
  }));
  const html = renderToStaticMarkup(
    createElement(ExampleReport, {
      entries,
      selectedRound: 2,
      title: '수강신청',
      problemId: 'test',
      caseId: 'example',
      score: 74,
      maximum: 100,
    }),
  );
  expect(html).toContain('74 / 100');
  expect(html).toContain('2회차 역량 분석');
  expect(html).toContain('역량별 점수');
  expect(html).toContain('회차별 변화');
  expect(html).toContain('기술 42점');
  expect(html.match(/동시 신청을 확인했어요/g)).toHaveLength(1);
  expect(html.match(/학점 제한을 확인해 보세요/g)).toHaveLength(1);
  expect(html.match(/풀이 리뷰 시작하기/g)).toHaveLength(1);
  expect(html).not.toContain('2회차 리뷰 보기');
});
vi.mock('@/app/(site)/home/mascot', () => ({ Mascot: () => null }));
vi.mock('./file-panes', () => ({
  ResultLayout: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => createElement('main', null, title, children),
}));
