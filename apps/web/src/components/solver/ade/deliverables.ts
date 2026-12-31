import type { WorkspaceDeliverable } from '@project-c/contracts';
import type { FileList } from '../practice/use-practice-link';
import { type GitState, MAIN } from './git-state';
import type { TreeLists } from './use-tree-lists';

export interface DeliverableCheck {
  readonly label: string;
  /** 있어야 할 자리. 여러 곳을 받으면 첫 번째다. */
  readonly path: string;
  /** 찾은 파일 */
  readonly file?: string;
  /** ready는 새로 만들었거나 고친 파일이 있음, given은 처음 받은 그대로임 */
  readonly status: 'ready' | 'given' | 'missing';
}

/** 제출할 것이 main에 있는지. 저장소를 쓰지 않는 작업 공간에서는 작업 폴더를 본다. */
export function checkDeliverables(
  rules: readonly WorkspaceDeliverable[],
  files: readonly string[],
  /** 처음 받은 것에서 달라진 파일. 모르면 있는지만 본다. */
  touched: ReadonlySet<string> | undefined,
): readonly DeliverableCheck[] {
  return rules.map(({ label, paths, exclude }) => {
    const found = files.filter(
      (file) =>
        !exclude?.includes(file) &&
        paths.some((path) =>
          path.endsWith('/') ? file.startsWith(path) : file === path,
        ),
    );
    const changed = found.find((file) => touched?.has(file) ?? true);
    return {
      label,
      path: paths[0],
      file: changed ?? found.at(0),
      status: changed ? 'ready' : found.length ? 'given' : 'missing',
    };
  });
}

/** 제출할 파일과 그것을 볼 수 있는 워크트리 */
export function filesToSubmit(
  git: GitState | null,
  lists: TreeLists,
): {
  readonly files: readonly string[];
  readonly touched?: ReadonlySet<string>;
  readonly tree?: string;
} {
  const tree = git ? git.trees.find(({ branch }) => branch === MAIN)?.id : MAIN;
  const list: FileList = tree === undefined ? [] : (lists[tree] ?? []);
  return {
    // 빈 파일은 제출한 것으로 보지 않는다.
    files:
      tree === undefined
        ? (git?.main?.files ?? [])
        : list.filter(({ size }) => size > 0).map(({ path }) => path),
    touched: git?.main && new Set(git.main.touched),
    tree,
  };
}
