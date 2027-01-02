import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { AssessmentLoading } from './assessment-loading';

test('시험 정보를 받기 전에는 임의의 제목이나 시간을 표시하지 않는다', () => {
  const html = renderToStaticMarkup(
    createElement(AssessmentLoading, { phase: 'opening' }),
  );
  expect(html).toContain('시험지를 준비하고 있어요');
  expect(html).not.toContain('제한 시간');
});

test.each([
  ['knowledge', 'AI 지식평가'],
  ['application', 'AI 활용평가'],
  ['professional', 'AI 전문평가'],
] as const)(
  '%s 입장과 제출에 같은 시험 정보를 표시한다',
  (assessment, label) => {
    const info = { assessment, title: '물류센터 선정', minutes: 45 };
    for (const phase of ['opening', 'submitting', 'checking'] as const) {
      const html = renderToStaticMarkup(
        createElement(AssessmentLoading, { ...info, phase }),
      );
      expect(html).toContain('role="status"');
      expect(html).toContain(label);
      expect(html).toContain(info.title);
      expect(html).toContain('제한 시간 45분');
      if (phase !== 'opening') {
        expect(html).not.toContain('시험지를 준비하고 있어요');
      }
      if (phase === 'submitting') {
        expect(html).toContain('답안을 제출하고 있어요');
      }
    }
  },
);
