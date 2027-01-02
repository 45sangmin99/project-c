import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AssessmentReport, ChoiceVerdict } from '@project-c/contracts';
import { expect, test } from 'vitest';
import { AssessmentResult } from './assessment-result';

const wrong: ChoiceVerdict = {
  number: 1,
  prompt: '어떤 방법이 맞나요?',
  choices: ['사례 재사용', '자료 검색', '온도 변경', '재학습'],
  selected: 3,
  correct: 2,
  verdict: 'incorrect',
  explanation: '온도만 바꿔서는 갱신된 자료를 읽을 수 없어요.',
};
const right: ChoiceVerdict = {
  ...wrong,
  number: 2,
  selected: 2,
  verdict: 'correct',
};
const empty: ChoiceVerdict = {
  ...wrong,
  number: 3,
  selected: null,
  verdict: 'blank',
};
const base: AssessmentReport = {
  version: 'sphinx-v1',
  state: 'complete',
  round: 1,
  assessment: 'knowledge',
  choices: [wrong, right, empty],
  rows: [],
  total: null,
};
function show(result: AssessmentReport) {
  return renderToStaticMarkup(
    createElement(AssessmentResult, { result, retry: () => {} }),
  );
}
test('지식평가에 총점 없이 맞힌 수, 오답·미응답 노트와 보기별 표시를 보여준다', () => {
  const html = show(base);
  expect(html).toContain('3문항 중 1문항을 맞혔어요');
  for (const text of [
    '오답노트',
    '미응답',
    '내 답',
    '정답',
    wrong.explanation,
    ...wrong.choices,
  ])
    expect(html).toContain(text);
  expect(html).not.toMatch(/총점|100점|미확정 항목 다시 채점|서술형|RAON/);
});
test('활용평가의 객관식 오답과 서술형 미확정 항목이 함께 보인다', () => {
  const html = show({
    ...base,
    assessment: 'application',
    choices: [wrong],
    state: 'partial',
    rows: [
      {
        id: 'a',
        title: '수치 확인',
        source: 'raon',
        points: 40,
        score: 40,
        detail: '수치 확인 완료',
        quote: '100건에서 115건',
      },
      {
        id: 'b',
        title: '검토',
        source: 'raon',
        points: 60,
        score: null,
        detail: '응답 지연',
      },
    ],
  });
  expect(html).toContain('미확정 항목 다시 채점');
  expect(html).toContain('40점 중 40점');
  expect(html).toContain('오답노트');
  expect(html).toContain('100건에서 115건');
  expect(html).toContain('서술형 채점 결과');
  expect(html).not.toMatch(/총점|채점 근거 보기/);
});
test('단답 채점은 서술형이나 AI 재시도 안내를 표시하지 않는다', () => {
  const html = show({
    ...base,
    assessment: 'application',
    choices: [right],
    total: 50,
    rows: [
      {
        id: 'short-2',
        title: '2번 · 정답',
        source: 'calculation',
        points: 50,
        score: 50,
        detail: '한 개',
      },
      {
        id: 'short-3',
        title: '3번 · 오답',
        source: 'calculation',
        points: 50,
        score: 0,
        detail: 'ID 목록',
      },
    ],
  });
  expect(html).toContain('단답형 채점 결과');
  expect(html).toContain('ID 목록');
  expect(html).not.toMatch(/서술형|미확정 항목 다시 채점/);
});
test('전문평가에서는 객관식 노트와 필터가 나타나지 않는다', () => {
  const html = show({
    ...base,
    assessment: 'professional',
    choices: [],
    total: 75,
    rows: [
      {
        id: 'csv',
        title: '원장',
        source: 'calculation',
        points: 100,
        score: 75,
        detail: '검산 결과',
      },
    ],
  });
  expect(html).toContain('자동 검산');
  expect(html).toContain('검산 결과');
  expect(html).not.toMatch(/오답노트|객관식|다시 볼 문제|채점 근거 보기/);
});
