import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../../../', import.meta.url);
const target = new URL('../public/practice/', import.meta.url);
await mkdir(new URL('assets/', target), { recursive: true });

// 기존 문제 목록과 풀이 화면에서 브라우저에 필요한 정적 파일만 가져온다.
const files = [
  'assets/PretendardVariable.woff2',
  'assets/LICENSE-Pretendard.txt',
  'assets/LICENSE-Lucide.txt',
  'assets/LICENSE-Editor.txt',
];
const html = await readFile(new URL('index.html', root), 'utf8');
const page = html.replace(
  /(src|href)="([\w./-]+\.(?:js|css))"/g,
  (_, attr, file) => {
    files.push(file);
    return `${attr}="/practice/${file}"`;
  },
);
for (const file of files) {
  await copyFile(new URL(file, root), new URL(file, target));
}
const enhancedPage = page
  .replace('</head>', '<link rel="stylesheet" href="/skills.css"></head>')
  .replace(
    '<script src="/practice/events.js">',
    '<script src="/skills.js"></script><script src="/practice/events.js">',
  );
await writeFile(new URL('index.html', target), enhancedPage);
