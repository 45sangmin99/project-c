import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { ExampleReport } from './example-report';

it('예시 결과에 총점과 회차별 리뷰를 남기고 역량별 점수는 표시하지 않는다', () => {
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
  expect(html).toContain('2회차 리뷰 보기');
  expect(html).toContain('학점 제한을 확인해 보세요.');
  expect(html).not.toMatch(
    /역량별 점수|역량 분석|기술 42점|기술 점수가|가장 많이 오른 구간/,
  );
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
