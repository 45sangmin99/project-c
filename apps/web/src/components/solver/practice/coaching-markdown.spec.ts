import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { CoachingMarkdown } from './coaching-markdown';

function render(text: string) {
  return renderToStaticMarkup(createElement(CoachingMarkdown, { text }));
}

test('평가 답변의 강조, 목록, API 경로와 SQL을 구분한다', () => {
  const html = render(
    '**구현에서 확인한 값**\n- 잔여석\n- `GET /health`\n\n```sql\nWHERE 잔여석 > 0\n```',
  );
  expect(html).toContain('<strong>구현에서 확인한 값</strong>');
  expect(html).toContain('<ul>');
  expect(html.match(/<li>/g)).toHaveLength(2);
  expect(html).toContain('<code>GET /health</code>');
  expect(html).toContain('<pre>');
  expect(html).toContain('WHERE 잔여석 &gt; 0');
});
test('답변에 포함된 HTML을 실행하거나 외부 이미지를 불러오지 않는다', () => {
  const html = render(
    '<script>alert(1)</script>\n\n![그림](https://example.org/a.png)',
  );
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<img');
  expect(html).toContain('그림');
});
