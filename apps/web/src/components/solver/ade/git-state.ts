import { z } from 'zod';

const changeSchema = z.object({
  path: z.string(),
  kind: z.enum(['added', 'modified', 'deleted']),
  added: z.number().optional(),
  removed: z.number().optional(),
  isBinary: z.boolean().optional(),
});
export type FileChange = z.infer<typeof changeSchema>;
const treeSchema = z.object({
  id: z.string(),
  branch: z.string().nullable(),
  head: z.string(),
  /** 파일 내용이 달라지면 바뀌는 값 */
  stamp: z.string(),
  /** 마지막 커밋 뒤에 바뀐 파일 */
  changes: z.array(changeSchema),
  /** main에서 갈라진 뒤에 바뀐 파일. main을 꺼냈으면 없다. */
  fromMain: z.array(changeSchema).optional(),
});
export type WorkTree = z.infer<typeof treeSchema>;
const commitSchema = z.object({
  id: z.string(),
  parents: z.array(z.string()),
  author: z.string(),
  at: z.number(),
  message: z.string(),
});
export type Commit = z.infer<typeof commitSchema>;
const stateSchema = z.object({
  /** 제출할 main의 모습. files는 main을 꺼낸 워크트리가 없을 때만 온다. */
  main: z
    .object({
      touched: z.array(z.string()),
      files: z.array(z.string()).optional(),
    })
    .optional(),
  trees: z.array(treeSchema),
  branches: z.array(z.object({ name: z.string(), tip: z.string() })),
  commits: z.array(commitSchema),
  /** 브랜치마다 main에 합칠 때 바뀌는 파일과 충돌하는 곳의 수 */
  merges: z.array(
    z.object({
      branch: z.string(),
      files: z.number(),
      conflicts: z.number(),
    }),
  ),
});
export type GitState = z.infer<typeof stateSchema>;

const packetSchema = z.discriminatedUnion('type', [
  stateSchema.extend({ type: z.literal('git.state') }),
  z.object({
    type: z.literal('session.state'),
    git: stateSchema.nullish(),
  }),
]);

/** 저장소의 상태가 든 소식이면 꺼낸다. */
export function readGitState(packet: unknown): GitState | null {
  const { data } = packetSchema.safeParse(packet);
  return data?.type === 'git.state' ? data : (data?.git ?? null);
}

export const MAIN = 'main';

/** 화면에 보일 워크트리 이름. main은 제출하는 작업 폴더다. */
export function treeName(id: string): string {
  return id === MAIN ? '작업 폴더' : id;
}

export function sumChanges(files: readonly FileChange[]): {
  readonly added: number;
  readonly removed: number;
} {
  return files.reduce(
    (sum, file) => ({
      added: sum.added + (file.added ?? 0),
      removed: sum.removed + (file.removed ?? 0),
    }),
    { added: 0, removed: 0 },
  );
}

/** 새 브랜치 이름을 정하기 전에 보일 이름. 이미 있는 이름과 겹치지 않는다. */
export function suggestBranch(state: GitState): string {
  let number = 1;
  const isTaken = (name: string) =>
    state.branches.some((branch) => branch.name === name) ||
    state.trees.some((tree) => tree.id === name);
  while (isTaken('work-' + number)) {
    number++;
  }
  return 'work-' + number;
}

const branchPattern = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:[./][\p{L}\p{N}_-]+)*$/u;

/** 쓸 수 없는 이름이면 이유를 돌려준다. */
export function checkBranch(name: string, state: GitState): string {
  if (name.length > 60 || !branchPattern.test(name) || name === 'HEAD') {
    return '글자, 숫자, -, _, /, .만 60자까지 쓸 수 있습니다.';
  }
  if (state.branches.some((branch) => branch.name === name)) {
    return '이미 있는 브랜치입니다.';
  }
  return state.trees.some((tree) => tree.id === name.replaceAll('/', '-'))
    ? '이미 있는 워크트리와 폴더 이름이 같습니다.'
    : '';
}
