import { MAIN } from './git-state';

/**
 * 연 파일을 가리키는 열쇠. 같은 경로라도 워크트리마다 다른 파일이다.
 * 제출하는 작업 폴더의 파일은 경로 그대로이고, 다른 워크트리는 이름과 줄바꿈을 앞에 붙인다. 경로에는 줄바꿈을 쓸 수 없다.
 */
export function fileKey(tree: string, path: string): string {
  return tree === MAIN ? path : tree + '\n' + path;
}

export function parseFileKey(key: string): {
  readonly tree: string;
  readonly path: string;
} {
  const at = key.indexOf('\n');
  return at < 0
    ? { tree: MAIN, path: key }
    : { tree: key.slice(0, at), path: key.slice(at + 1) };
}

export interface ChangeTarget {
  readonly tree: string;
  /** 커밋 전(head), main과 비교(main), 또는 커밋 번호 */
  readonly from: string;
  readonly path: string;
}

export function changeKey({ tree, from, path }: ChangeTarget): string {
  return [tree, from, path].join('\n');
}

export function parseChangeKey(key: string): ChangeTarget {
  const [tree = MAIN, from = 'head', path = ''] = key.split('\n');
  return { tree, from, path };
}
