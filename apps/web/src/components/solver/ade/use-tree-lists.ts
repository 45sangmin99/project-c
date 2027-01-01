import { workspaceFileList, type WorkspaceInput } from '@project-c/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';
import type { FileList } from '../practice/use-practice-link';
import { type GitState, MAIN } from './git-state';

const packetSchema = z.object({
  type: z.literal('tree.files'),
  tree: z.string(),
  files: workspaceFileList.shape.files,
});

export type TreeLists = Readonly<Record<string, FileList>>;

/** 워크트리마다의 파일 목록. 제출하는 작업 폴더가 아닌 곳은 내용이 달라졌을 때만 다시 묻는다. */
export function useTreeLists({
  send,
  main,
  git,
  isConnected,
}: {
  readonly send: (message: WorkspaceInput) => boolean;
  readonly main: FileList;
  readonly git: GitState | null;
  readonly isConnected: boolean;
}): {
  readonly lists: TreeLists;
  readonly receive: (packet: unknown) => void;
} {
  const [others, setOthers] = useState<TreeLists>({});
  const stamps = useRef(new Map<string, string>());
  useEffect(() => {
    if (!isConnected) {
      stamps.current.clear();
      return;
    }
    for (const { id, stamp } of git?.trees ?? []) {
      if (id !== MAIN && stamps.current.get(id) !== stamp) {
        if (send({ type: 'file.list', data: { tree: id } })) {
          stamps.current.set(id, stamp);
        }
      }
    }
  }, [git, isConnected, send]);
  const receive = useCallback((packet: unknown) => {
    const { data } = packetSchema.safeParse(packet);
    if (data) {
      setOthers((lists) => ({ ...lists, [data.tree]: data.files }));
    }
  }, []);
  const lists = useMemo(() => ({ ...others, [MAIN]: main }), [others, main]);
  return { lists, receive };
}
