import { workspaceFile, type WorkspaceInput } from '@project-c/contracts';
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';
import { z } from 'zod';
import { issues } from '../practice/use-practice-link';
import { fileKey, parseFileKey } from './file-key';
import { MAIN } from './git-state';
import { isDirty, type OpenFiles, reduceFiles } from './open-files';
import type { TreeLists } from './use-tree-lists';

const packetSchema = z.discriminatedUnion('type', [
  workspaceFile.extend({
    type: z.literal('file.content'),
    requestId: z.string(),
  }),
  z.object({ type: z.literal('file.saved'), requestId: z.string() }),
  z.object({
    type: z.literal('error'),
    code: z.string(),
    requestId: z.string().optional(),
  }),
]);

/** 서버에 보낼 자리. 예전 실행 이미지는 tree를 모르므로 제출하는 폴더면 넣지 않는다. */
function place(key: string): { readonly path: string; readonly tree?: string } {
  const { tree, path } = parseFileKey(key);
  return tree === MAIN ? { path } : { path, tree };
}

/** 파일은 모두 열쇠(file-key.ts)로 가리킨다. */
export interface FileActions {
  readonly read: (path: string) => void;
  readonly create: (path: string) => void;
  readonly edit: (path: string, text: string) => void;
  readonly save: (path: string) => void;
  readonly remove: (path: string) => void;
  readonly forget: (path: string) => void;
  readonly takeOutside: (path: string) => void;
  readonly keepMine: (path: string) => void;
}

/** 연 파일을 읽고 저장한다. 서버에서 파일이 바뀌면 보고 있는 파일만 다시 읽는다. */
export function useOpenFiles({
  send,
  lists,
  visible,
  isConnected,
  onRemoved,
}: {
  readonly send: (message: WorkspaceInput) => boolean;
  readonly lists: TreeLists;
  /** 지금 칸에 보이는 파일 */
  readonly visible: readonly string[];
  readonly isConnected: boolean;
  readonly onRemoved: (path: string) => void;
}): {
  readonly files: OpenFiles;
  readonly actions: FileActions;
  readonly receive: (packet: unknown) => void;
} {
  const [files, dispatch] = useReducer(reduceFiles, {});
  const latest = useRef(files);
  useEffect(() => {
    latest.current = files;
  });

  const request = useCallback(
    (path: string, isAutomatic: boolean) => {
      const id = crypto.randomUUID();
      const isSent = send({
        type: 'file.read',
        requestId: id,
        data: { ...place(path), ...(isAutomatic ? { automatic: true } : {}) },
      });
      if (isSent) {
        dispatch({ type: 'read', path, id });
      }
    },
    [send],
  );

  const receive = useCallback((packet: unknown) => {
    const parsed = packetSchema.safeParse(packet);
    if (!parsed.success) {
      return;
    }
    const event = parsed.data;
    if (event.type === 'file.content') {
      dispatch({ type: 'loaded', text: event.text, id: event.requestId });
    } else if (event.type === 'file.saved') {
      dispatch({ type: 'saved', id: event.requestId });
    } else {
      dispatch({
        type: 'failed',
        id: event.requestId,
        error: issues[event.code] ?? '파일을 처리하지 못했습니다.',
      });
    }
  }, []);

  useEffect(() => {
    if (!isConnected) {
      dispatch({ type: 'reconnect' });
    }
  }, [isConnected]);

  // 목록이 새로 오면 그 워크트리의 연 파일이 모두 낡은 것으로 보고, 보이는 것부터 다시 읽는다.
  const stale = useRef(new Set<string>());
  const known = useRef(lists);
  const shown = JSON.stringify(visible);
  useEffect(() => {
    if (known.current !== lists) {
      const previous = known.current;
      known.current = lists;
      for (const { path: key } of Object.values(latest.current)) {
        const { tree } = parseFileKey(key);
        const [before, now] = [previous[tree], lists[tree]];
        if (!now || before === now) {
          continue;
        }
        const isIn = (list: typeof now | undefined) =>
          list?.some((file) => fileKey(tree, file.path) === key) === true;
        if (isIn(before) && !isIn(now)) {
          onRemoved(key);
        } else if (isIn(now)) {
          stale.current.add(key);
        }
      }
    }
    if (!isConnected) {
      return;
    }
    for (const path of z.array(z.string()).parse(JSON.parse(shown))) {
      const file = latest.current[path];
      if (!file) {
        request(path, true);
      } else if (stale.current.delete(path) && !file.writing) {
        request(path, true);
      }
    }
  }, [lists, shown, isConnected, request, onRemoved]);

  const actions = useMemo(
    (): FileActions => ({
      read(path) {
        stale.current.delete(path);
        if (!latest.current[path] || latest.current[path].status === 'failed') {
          request(path, false);
        }
      },
      create: (path) => dispatch({ type: 'create', path }),
      edit: (path, text) => dispatch({ type: 'edit', path, text }),
      save(path) {
        const file = latest.current[path];
        if (!isDirty(file) || file.writing) {
          return;
        }
        const id = crypto.randomUUID();
        if (
          send({
            type: 'file.write',
            requestId: id,
            data: { ...place(path), text: file.text },
          })
        ) {
          dispatch({ type: 'write', path, id });
        }
      },
      remove(path) {
        send({
          type: 'file.delete',
          requestId: crypto.randomUUID(),
          data: place(path),
        });
      },
      forget: (path) => dispatch({ type: 'forget', path }),
      takeOutside: (path) => dispatch({ type: 'take-outside', path }),
      keepMine: (path) => dispatch({ type: 'keep-mine', path }),
    }),
    [request, send],
  );
  return { files, actions, receive };
}
