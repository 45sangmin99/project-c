import { expect, it } from 'vitest';
import { highlight } from './highlight';

it('색을 칠해도 글은 한 글자도 바뀌지 않는다', () => {
  const samples: [string, string][] = [
    ['ts', "const a = 'x\\'y'; // 끝\nfoo(1.5, `b${c}`);"],
    ['py', '# 주석\ndef run(a):\n  return "값"'],
    ['json', '{"a": true, "b": [1, null]}'],
    ['toString', 'const'],
    ['md', '# 제목'],
  ];
  for (const [language, text] of samples) {
    expect(
      highlight(text, language)
        .map((token) => token.text)
        .join(''),
    ).toBe(text);
  }
  expect(highlight('const a = 1', 'ts')[0]).toEqual({
    kind: 'keyword',
    text: 'const',
  });
  expect(highlight('const', 'toString')).toEqual([
    { kind: 'plain', text: 'const' },
  ]);
});
