import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildTree, fileIcon, folderIcon } from './file-tree';

describe('파일 나무', () => {
  it('폴더를 먼저 놓고 이름순으로 정렬한다', () => {
    const tree = buildTree([
      'b.md',
      'src/z.ts',
      'src/a/2.ts',
      'a10.md',
      'a9.md',
    ]);
    expect(tree.map((entry) => entry.path)).toEqual([
      'src',
      'a9.md',
      'a10.md',
      'b.md',
    ]);
    expect(tree[0]).toMatchObject({
      type: 'folder',
      children: [
        { type: 'folder', path: 'src/a', children: [{ path: 'src/a/2.ts' }] },
        { type: 'file', name: 'z.ts' },
      ],
    });
  });

  it('고른 그림이 모두 있다', () => {
    const names = [
      ...['a.ts', 'a.test.ts', 'a.spec.jsx', 'README.md', 'x.unknown'].map(
        fileIcon,
      ),
      ...['Dockerfile', 'pom.xml', 'constructor', '.gitignore'].map(fileIcon),
      ...['src', 'tests', 'data', 'toString'].flatMap((name) => [
        folderIcon(name, true),
        folderIcon(name, false),
      ]),
    ];
    for (const name of names) {
      expect(
        existsSync(
          new URL(`../../../../public/file-icons/${name}.svg`, import.meta.url),
        ),
        name,
      ).toBe(true);
    }
    expect(fileIcon('src/constructor')).toBe('file');
  });
});
