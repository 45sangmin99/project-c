import type { WorkspacePreparing } from '@project-c/contracts';

export const WORKSPACE_STEPS: readonly {
  readonly stage: WorkspacePreparing['stage'];
  readonly todo: string;
  readonly doing: string;
  readonly done: string;
}[] = [
  {
    stage: 'placing',
    todo: '자리 찾기',
    doing: '실행할 자리를 찾고 있어요',
    done: '자리를 잡았어요',
  },
  {
    stage: 'downloading',
    todo: '도구 내려받기',
    doing: '도구를 내려받고 있어요',
    done: '도구를 내려받았어요',
  },
  {
    stage: 'connecting',
    todo: '작업 공간 연결',
    doing: '작업 공간에 연결하고 있어요',
    done: '연결했어요',
  },
];
