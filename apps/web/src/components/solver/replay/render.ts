import 'server-only';
import { verdicts, essayLabels } from './verdicts';
import { readFile } from 'node:fs/promises';
export async function renderReplay(data: object) {
  const [template, css, script] = await Promise.all([
    readFile('.local/prototype-a/work.html', 'utf8'),
    readFile('src/components/solver/replay/review.css', 'utf8'),
    readFile('src/components/solver/replay/review.js', 'utf8'),
  ]);
  const payload = JSON.stringify({ ...data, verdicts, essayLabels }).replaceAll(
    '<',
    '\\u003c',
  );
  const html = template
    .replace(
      '</head>',
      () =>
        '<link rel="icon" href="/icon.svg"><style>' + css + '</style></head>',
    )
    .replace(
      '</body>',
      () =>
        '<script type="application/json" id="sample">' +
        payload +
        '</script><script>' +
        script +
        '</script></body>',
    );
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'SAMEORIGIN',
    },
  });
}
