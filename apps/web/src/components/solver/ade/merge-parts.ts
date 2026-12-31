import type { WorkspaceInput } from '@project-c/contracts';
import type { MergeChoice, MergeChoices } from './ade-context';
import type { ConflictFile, MergePart, MergePlan } from './use-git';

export type ConflictPart = Extract<MergePart, { ours: unknown }>;

/** 충돌한 곳의 번호. 내용을 함께 담아, 그사이 파일이 바뀌면 다시 고르게 한다. */
export function conflictKey(
  path: string,
  index: number,
  part?: ConflictPart,
): string {
  return JSON.stringify([path, index, part?.ours, part?.theirs]);
}

export function conflictsIn(
  file: ConflictFile,
): readonly { readonly key: string; readonly part?: ConflictPart }[] {
  return file.kind === 'text'
    ? file.parts.flatMap((part, index) =>
        'ours' in part
          ? [{ key: conflictKey(file.path, index, part), part }]
          : [],
      )
    : [{ key: conflictKey(file.path, 0) }];
}

export function chosenLines(
  part: ConflictPart,
  choice: MergeChoice,
): readonly string[] {
  switch (choice.kind) {
    case 'ours':
      return part.ours;
    case 'theirs':
      return part.theirs;
    case 'both':
      return [...part.ours, ...part.theirs];
    case 'edit':
      return choice.text ? choice.text.replace(/\n$/, '').split('\n') : [];
    default:
      throw new Error(`처리하지 않은 답: ${choice satisfies never}`);
  }
}

export function countLeft(plan: MergePlan, choices: MergeChoices): number {
  return plan.files
    .flatMap(conflictsIn)
    .filter(({ key }) => !Object.hasOwn(choices, key)).length;
}

type Resolutions = Extract<
  WorkspaceInput,
  { type: 'git.merge' }
>['data']['resolutions'];

/** 고른 답으로 파일마다의 최종 내용을 만든다. 하나라도 고르지 않았으면 null이다. */
export function resolve(
  plan: MergePlan,
  choices: MergeChoices,
): NonNullable<Resolutions> | null {
  const result: NonNullable<Resolutions> = {};
  for (const file of plan.files) {
    if (file.kind !== 'text') {
      const choice = choices[conflictKey(file.path, 0)];
      if (choice?.kind !== 'ours' && choice?.kind !== 'theirs') {
        return null;
      }
      result[file.path] = { side: choice.kind };
      continue;
    }
    const lines: string[] = [];
    for (const [index, part] of file.parts.entries()) {
      if ('lines' in part) {
        lines.push(...part.lines);
        continue;
      }
      const choice = choices[conflictKey(file.path, index, part)];
      if (!choice) {
        return null;
      }
      lines.push(...chosenLines(part, choice));
    }
    result[file.path] = { text: lines.length ? lines.join('\n') + '\n' : '' };
  }
  return result;
}
