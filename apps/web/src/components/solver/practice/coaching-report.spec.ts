import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CoachingReport } from './coaching-report';
const scores = { 기술: 90, 의도: 75, 인지: 45 };
const feedback = {
  기술: '오류 응답',
  의도: '선택 이유',
  인지: '처리 순서를 설명해 보세요.',
};
test('첫 평가에서 최저 역량의 보완점만 표시하고 없는 순위나 기록은 숨긴다', () => {
  const html = renderToStaticMarkup(
    createElement(CoachingReport, { scores, feedback }),
  );
  expect(html).toContain(feedback.인지);
  for (const text of [
    feedback.기술,
    feedback.의도,
    '사용자 평균',
    '종합 순위',
    '재응시 기록',
    '예시 점수',
  ])
    expect(html).not.toContain(text);
});
test('같은 날 다시 풀어도 각 점수와 변화, 비교 순위가 보인다', () => {
  const html = renderToStaticMarkup(
    createElement(CoachingReport, {
      scores,
      feedback,
      ranking: {
        overall: 2,
        participants: 3,
        average: scores,
        skills: { 기술: 1, 의도: 2, 인지: 3 },
      },
      progress: {
        points: [
          { label: '05.03', score: 20 },
          { label: '05.03', score: 45 },
        ],
        summary: '달라진 점',
        next: '다음 풀이',
      },
    }),
  );
  for (const text of [
    '05.03 20점, 05.03 45점',
    '달라진 점',
    '사용자 평균',
    '종합 순위',
    '재응시 기록',
  ])
    expect(html).toContain(text);
});

test('인지 0점에서 추가 질문과 근거 없는 통계를 표시하지 않는다', () => {
  const props = {
    scores: { ...scores, 인지: 0 },
    feedback: { ...feedback, 인지: '무의미한 문자' },
  };
  const html = renderToStaticMarkup(createElement(CoachingReport, props));
  expect(html).not.toContain('무의미한');
  expect(html).not.toContain('조건문 하나');
  expect(html).not.toContain('점 올랐어요');
  const ranked = renderToStaticMarkup(
    createElement(CoachingReport, {
      ...props,
      ranking: {
        overall: 6,
        participants: 6,
        skills: scores,
        average: scores,
        retryGain: { 기술: 2, 의도: -2, 인지: 5 },
      },
    }),
  );
  expect(ranked).toContain('인지 점수가 평균 5점 올랐어요');
});

test('시연 집단의 행동별 점수 차이와 실제 순위 변화를 구분한다', () => {
  const view = (rank: number) =>
    renderToStaticMarkup(
      createElement(CoachingReport, {
        scores: { ...scores, 인지: 0 },
        feedback,
        retryHref: '/problems/musinsa',
        ranking: {
          overall: 42,
          participants: 101,
          skills: scores,
          average: scores,
          projection: { axis: '인지', gap: 5, points: 5, rank, next: 7 },
        },
      }),
    );
  expect(view(38)).not.toContain('조건문 하나');
  expect(view(38)).toContain('다시 풀기');
  expect(view(38)).toContain('4계단');
  expect(view(38)).toContain('38등');
  expect(view(38)).not.toContain('시연 데이터 기준');
  expect(view(42)).not.toContain('계단');
  expect(view(42)).toContain('7점 더 받으면');
});
