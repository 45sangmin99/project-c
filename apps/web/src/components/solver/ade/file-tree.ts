const collator = new Intl.Collator('ko', { numeric: true });

export interface TreeFolder {
  readonly type: 'folder';
  readonly name: string;
  readonly path: string;
  readonly children: readonly TreeEntry[];
}
export type TreeEntry =
  | TreeFolder
  | { readonly type: 'file'; readonly name: string; readonly path: string };

/** 경로 목록을 폴더 나무로 바꾼다. 폴더를 먼저 놓는다. */
export function buildTree(paths: readonly string[], parent = ''): TreeEntry[] {
  const folders = new Map<string, string[]>();
  const entries: TreeEntry[] = [];
  for (const path of paths) {
    const [name, ...rest] = path.slice(parent.length).split('/');
    if (rest.length) {
      folders.set(name, [...(folders.get(name) ?? []), path]);
    } else {
      entries.push({ type: 'file', name, path });
    }
  }
  for (const [name, inside] of folders) {
    const path = parent + name;
    entries.push({
      type: 'folder',
      name,
      path,
      children: buildTree(inside, path + '/'),
    });
  }
  return entries.sort((a, b) =>
    a.type === b.type
      ? collator.compare(a.name, b.name)
      : a.type === 'folder'
        ? -1
        : 1,
  );
}

const names: Readonly<Record<string, string>> = {
  'package.json': 'nodejs',
  'package-lock.json': 'nodejs',
  'tsconfig.json': 'tsconfig',
  'readme.md': 'readme',
  'claude.md': 'claude',
  '.gitignore': 'git',
  '.gitattributes': 'git',
  dockerfile: 'docker',
  'compose.yaml': 'docker',
  'docker-compose.yml': 'docker',
  'pom.xml': 'maven',
  license: 'license',
};
const extensions: Readonly<Record<string, string>> = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'react',
  ts: 'typescript',
  mts: 'typescript',
  tsx: 'react_ts',
  json: 'json',
  md: 'markdown',
  csv: 'table',
  tsv: 'table',
  xlsx: 'table',
  html: 'html',
  css: 'css',
  py: 'python',
  ipynb: 'jupyter',
  java: 'java',
  kt: 'kotlin',
  kts: 'kotlin',
  gradle: 'gradle',
  sql: 'database',
  db: 'database',
  sqlite: 'database',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  xml: 'xml',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'svg',
  pdf: 'pdf',
  sh: 'console',
  txt: 'document',
  log: 'document',
  ini: 'settings',
  conf: 'settings',
  go: 'go',
  rs: 'rust',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  swift: 'swift',
  vue: 'vue',
  lock: 'lock',
};
const folderNames: Readonly<Record<string, string>> = {
  src: 'src',
  docs: 'docs',
  doc: 'docs',
  test: 'test',
  tests: 'test',
  __tests__: 'test',
  data: 'database',
  database: 'database',
  db: 'database',
  prompts: 'prompts',
  public: 'public',
  static: 'public',
  config: 'config',
  scripts: 'scripts',
  components: 'components',
};

/** public/file-icons에 있는 Material Icon Theme 그림의 이름 */
export function fileIcon(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  if (/\.(?:test|spec)\.[cm]?tsx?$/.test(name)) {
    return 'test-ts';
  }
  if (/\.(?:test|spec)\.[cm]?jsx?$/.test(name)) {
    return 'test-js';
  }
  const extension = name.slice(name.lastIndexOf('.') + 1);
  if (Object.hasOwn(names, name)) {
    return names[name];
  }
  return Object.hasOwn(extensions, extension) ? extensions[extension] : 'file';
}

export function folderIcon(name: string, isOpen: boolean): string {
  const key = name.toLowerCase();
  const kind = Object.hasOwn(folderNames, key) ? '-' + folderNames[key] : '';
  return 'folder' + kind + (isOpen ? '-open' : '');
}
