import type { WorkspaceInput } from '@project-c/contracts';
import { useCallback, useMemo, useState } from 'react';
import { z } from 'zod';
import { type FileChange, type GitState, readGitState } from './git-state';
import { useRequests } from './use-requests';

const sideSchema = z.object({
  text: z.string().nullable(),
  isBinary: z.boolean().optional(),
  isLarge: z.boolean().optional(),
});
export type FileSide = z.infer<typeof sideSchema>;
const diffSchema = z.object({ before: sideSchema, after: sideSchema });
export type FileDiff = z.infer<typeof diffSchema>;
const showSchema = z.object({
  files: z.array(
    z.object({
      path: z.string(),
      kind: z.enum(['added', 'modified', 'deleted']),
      added: z.number().optional(),
      removed: z.number().optional(),
      isBinary: z.boolean().optional(),
    }),
  ),
});
const partSchema = z.union([
  z.object({ lines: z.array(z.string()) }),
  z.object({
    ours: z.array(z.string()),
    base: z.array(z.string()),
    theirs: z.array(z.string()),
  }),
]);
export type MergePart = z.infer<typeof partSchema>;
const conflictSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    path: z.string(),
    parts: z.array(partSchema),
  }),
  z.object({
    kind: z.literal('deleted'),
    path: z.string(),
    ours: z.string().nullable(),
    theirs: z.string().nullable(),
  }),
  z.object({ kind: z.literal('binary'), path: z.string() }),
]);
export type ConflictFile = z.infer<typeof conflictSchema>;
const planSchema = z.object({
  branch: z.string(),
  ours: z.string(),
  theirs: z.string(),
  files: z.array(conflictSchema),
  paths: z.array(z.string()),
});
export type MergePlan = z.infer<typeof planSchema>;
const switchSchema = z.object({ clash: z.array(z.string()).optional() });
const mergeSchema = z.object({ dirty: z.array(z.string()).optional() });
const treeSchema = z.object({ id: z.string() });
const doneSchema = z.object({});

const messages: Readonly<Record<string, string>> = {
  BUSY: 'AI가 이 워크트리에서 동작 중입니다. 끝난 뒤 다시 시도해 주세요.',
  NOTHING: '바뀐 내용이 없습니다.',
  EXISTS: '이미 쓰고 있는 이름입니다.',
  NAME: '쓸 수 없는 이름입니다.',
  IN_USE: '다른 워크트리에서 꺼내 둔 브랜치입니다.',
  DETACHED: '브랜치를 꺼내지 않은 상태라 커밋할 수 없습니다.',
  CONFLICT: '그사이 브랜치가 바뀌었습니다. 바뀐 내용을 다시 확인해 주세요.',
  GIT_LIMIT: '워크트리는 6개, 브랜치는 40개까지 만들 수 있습니다.',
};
export class GitFailure extends Error {
  constructor(readonly code: string) {
    super(
      messages[code] ??
        '처리하지 못했습니다. 터미널에서 git status로 상태를 확인해 주세요.',
    );
  }
}

export interface Git {
  /** 서버에 저장소가 없으면 null */
  readonly state: GitState | null;
  readonly diff: (
    tree: string,
    path: string,
    from: string,
  ) => Promise<FileDiff>;
  readonly show: (commit: string) => Promise<readonly FileChange[]>;
  readonly plan: (branch: string) => Promise<MergePlan>;
  readonly commit: (
    tree: string,
    message: string,
    paths: readonly string[],
  ) => Promise<void>;
  /** 새 워크트리의 이름을 돌려준다. */
  readonly createTree: (branch: string, from?: string) => Promise<string>;
  readonly createBranch: (tree: string, branch: string) => Promise<void>;
  /** 커밋하지 않은 변경과 겹치는 파일을 돌려준다. 비어 있으면 바꾼 것이다. */
  readonly switchBranch: (
    tree: string,
    branch: string,
  ) => Promise<readonly string[]>;
  /** main에 커밋하지 않아 합치지 못한 파일을 돌려준다. 비어 있으면 합친 것이다. */
  readonly merge: (
    plan: MergePlan,
    resolutions: Extract<
      WorkspaceInput,
      { type: 'git.merge' }
    >['data']['resolutions'],
  ) => Promise<readonly string[]>;
}

const TIMEOUT_MS = 40_000;
const fail = (code = 'GIT') => new GitFailure(code);

export function useGit(
  send: (message: WorkspaceInput) => boolean,
  isConnected: boolean,
): Git & { readonly receive: (packet: unknown) => void } {
  const [state, setState] = useState<GitState | null>(null);
  const { ask, receive: receiveResult } = useRequests({
    send,
    isConnected,
    type: 'git.result',
    timeout: TIMEOUT_MS,
    fail,
  });
  const receive = useCallback(
    (packet: unknown) => {
      const next = readGitState(packet);
      if (next) {
        setState(next);
      }
      receiveResult(packet);
    },
    [receiveResult],
  );
  return useMemo(
    () => ({
      state,
      receive,
      diff: (tree, path, from) =>
        ask({ type: 'git.diff', data: { tree, path, from } }, diffSchema),
      show: async (commit) =>
        (await ask({ type: 'git.show', data: { commit } }, showSchema)).files,
      plan: (branch) => ask({ type: 'git.plan', data: { branch } }, planSchema),
      async commit(tree, message, paths) {
        await ask(
          { type: 'git.commit', data: { tree, message, paths: [...paths] } },
          doneSchema,
        );
      },
      createTree: async (branch, from) =>
        (await ask({ type: 'git.tree', data: { branch, from } }, treeSchema))
          .id,
      async createBranch(tree, branch) {
        await ask({ type: 'git.branch', data: { tree, branch } }, doneSchema);
      },
      switchBranch: async (tree, branch) =>
        (
          await ask(
            { type: 'git.switch', data: { tree, branch } },
            switchSchema,
          )
        ).clash ?? [],
      merge: async ({ branch, ours, theirs }, resolutions) =>
        (
          await ask(
            { type: 'git.merge', data: { branch, ours, theirs, resolutions } },
            mergeSchema,
          )
        ).dirty ?? [],
    }),
    [state, receive, ask],
  );
}
