import type { WorkFile } from './solver';

export type ProjectEntry = {
  readonly path: string;
  readonly name: string;
  readonly kind: 'folder' | 'file';
  readonly readOnly: boolean;
  readonly size: number;
};

const collator = new Intl.Collator('ko', { numeric: true });
const encoder = new TextEncoder();

export function projectEntries(
  files: readonly WorkFile[],
  editable: readonly WorkFile[],
  directory: string,
  query: string,
): ProjectEntry[] {
  const writable = new Set(editable.map((file) => file.name));
  const prefix = directory ? directory + '/' : '';
  const term = query.trim().normalize().toLowerCase();
  const entries: ProjectEntry[] = [];
  const folders = new Map<
    string,
    { children: Set<string>; readOnly: boolean }
  >();

  for (const { name: path, text, size } of files) {
    const readOnly = !writable.has(path);
    if (!path.startsWith(prefix)) {
      continue;
    }

    const parts = path.slice(prefix.length).split('/');
    let parent = prefix;
    for (const [index, name] of parts.entries()) {
      const next = parts[index + 1];
      const matches = name.normalize().toLowerCase().includes(term);
      if (!next) {
        if (matches) {
          entries.push({
            path,
            name,
            kind: 'file',
            readOnly,
            size: size ?? encoder.encode(text).length,
          });
        }
        break;
      }

      const folderPath = parent + name;
      if (matches) {
        const folder = folders.get(folderPath) ?? {
          children: new Set<string>(),
          readOnly: true,
        };
        folder.children.add(next);
        folder.readOnly &&= readOnly;
        folders.set(folderPath, folder);
      }
      if (!term) {
        break;
      }
      parent = folderPath + '/';
    }
  }

  for (const [path, { children, readOnly }] of folders) {
    entries.push({
      path,
      name: path.slice(path.lastIndexOf('/') + 1),
      kind: 'folder',
      readOnly,
      size: children.size,
    });
  }

  return entries.sort((a, b) => {
    if (a.kind !== b.kind) {
      return a.kind === 'folder' ? -1 : 1;
    }
    return collator.compare(a.name, b.name) || collator.compare(a.path, b.path);
  });
}
