import { workspacePath } from '@project-c/contracts';
import { STATEMENT, type WorkFile } from '../solver';
import type { FileData, FileList } from './use-practice-link';

export function statementPath(files: FileList) {
  for (const name of ['PROBLEM.md', STATEMENT, 'README.md']) {
    const match = files.find(
      (file) => file.path.toLowerCase() === name.toLowerCase(),
    );
    if (match) return match.path;
  }
  return undefined;
}

export function validatePath(path: string, files: WorkFile[]) {
  if (!workspacePath.safeParse(path).success)
    return '폴더와 파일 이름을 확인해 주세요.';
  if (
    files.some(
      ({ name }) =>
        name === path ||
        name.startsWith(path + '/') ||
        path.startsWith(name + '/'),
    )
  ) {
    return '이미 사용 중인 경로입니다.';
  }
  return '';
}

// 목록에는 경로와 크기만 있다. 편집기에 연 파일만 본문을 가져온다.
export function projectFiles(
  files: FileList,
  draft: FileData,
  dirty: boolean,
): WorkFile[] {
  const entries: WorkFile[] = files.map(({ path, size }) => ({
    name: path,
    size,
    text: path === draft.path ? draft.text : '',
    modified: path === draft.path && dirty,
  }));
  if (draft.path && !entries.some((entry) => entry.name === draft.path)) {
    entries.push({ name: draft.path, text: draft.text, modified: dirty });
  }
  return entries;
}
