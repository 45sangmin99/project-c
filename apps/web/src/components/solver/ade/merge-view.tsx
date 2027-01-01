import {
  IconArrowRight,
  IconCheck,
  IconGitBranch,
  IconGitMerge,
  IconPencil,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { type MergeChoice, type MergeChoices, useWork } from './ade-context';
import { TextButton } from './buttons';
import { CodeText } from './code-text';
import { FileIcon } from './file-icon';
import { MAIN } from './git-state';
import { languageOf } from './highlight';
import {
  chosenLines,
  conflictKey,
  type ConflictPart,
  conflictsIn,
  countLeft,
  resolve,
} from './merge-parts';
import { type ConflictFile, GitFailure, type MergePlan } from './use-git';

const noChoices: MergeChoices = {};

/** 같은 곳을 다르게 고친 자리마다 어느 쪽을 쓸지 고른다. 한쪽만 고친 곳은 저절로 합친다. */
export function MergeView({ branch }: { readonly branch: string }) {
  const {
    git,
    mergeChoices,
    changeMergeChoices,
    showRight,
    showTree,
    isBlocked,
  } = useWork();
  const { state } = git;
  const tips = [MAIN, branch]
    .map((name) => state?.branches.find((item) => item.name === name)?.tip)
    .join(' ');
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const { plan: readPlan } = git;
  useEffect(() => {
    let isGone = false;
    readPlan(branch).then(
      (next) => {
        if (!isGone) {
          setPlan(next);
          setError('');
        }
      },
      (failure: unknown) =>
        !isGone &&
        setError(
          failure instanceof GitFailure
            ? failure.message
            : '합칠 내용을 읽지 못했습니다.',
        ),
    );
    return () => {
      isGone = true;
    };
    // 두 브랜치 가운데 하나라도 새 커밋이 생기면 다시 계산한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch, tips]);

  const choices = mergeChoices[branch] ?? noChoices;
  if (!plan) {
    return (
      <p role="status" className="m-auto p-6 text-(--ade-muted)">
        {error || '합칠 내용을 견주고 있습니다'}
      </p>
    );
  }
  if (!plan.paths.length) {
    return (
      <div className="m-auto grid justify-items-center gap-2 p-6 text-center">
        <h2 className="text-(length:--ade-title) font-bold text-(--ade-ink)">
          main에 모두 합쳤습니다
        </h2>
        <p className="text-(--ade-muted)">{branch}에 남은 변경이 없습니다.</p>
        <TextButton
          look="line"
          onClick={() => {
            showTree(
              state?.trees.find((tree) => tree.branch === MAIN)?.id ?? MAIN,
            );
            showRight('changes');
          }}
        >
          main의 변경 보기
        </TextButton>
      </div>
    );
  }
  const total = plan.files.flatMap(conflictsIn).length;
  const left = countLeft(plan, choices);
  const clean = plan.paths.filter(
    (path) => !plan.files.some((file) => file.path === path),
  );
  const choose = (key: string, choice: MergeChoice | null) =>
    changeMergeChoices(branch, (all) =>
      choice
        ? { ...all, [key]: choice }
        : Object.fromEntries(
            Object.entries(all).filter(([other]) => other !== key),
          ),
    );
  async function merge(target: MergePlan) {
    const resolutions = resolve(target, choices);
    if (!resolutions) {
      return;
    }
    setIsBusy(true);
    setError('');
    try {
      const dirty = await git.merge(target, resolutions);
      if (dirty.length) {
        setError(
          `main에 커밋하지 않은 변경이 있어 합칠 수 없습니다: ${dirty.join(', ')}`,
        );
      } else {
        changeMergeChoices(branch, () => ({}));
      }
    } catch (failure) {
      setError(
        failure instanceof GitFailure
          ? failure.message
          : '합치지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      setIsBusy(false);
    }
  }
  return (
    <>
      <div className="flex h-8.5 shrink-0 items-center gap-1.75 border-b border-(--ade-line) px-4 text-(length:--ade-m) text-(--ade-muted)">
        <IconGitBranch size={14} aria-hidden />
        <span className="truncate">{branch}</span>
        <IconArrowRight size={14} aria-hidden />
        <IconGitBranch size={14} aria-hidden />
        main
      </div>
      <div
        tabIndex={0}
        aria-label="충돌 풀기"
        className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 focus-visible:outline-offset-[-3px]"
      >
        {plan.files.map((file) => (
          <FileConflicts
            key={file.path}
            file={file}
            branch={branch}
            choices={choices}
            onChoose={choose}
          />
        ))}
        {clean.length > 0 && (
          <section className="pt-5">
            <h3 className="text-(length:--ade-m) text-(--ade-muted)">
              저절로 합치는 파일 {clean.length}개
            </h3>
            <ul className="mt-1 grid gap-0.5">
              {clean.map((path) => (
                <li
                  key={path}
                  className="flex min-h-7 items-center gap-2 text-(length:--ade-m)"
                >
                  <FileIcon path={path} />
                  <span className="truncate">{path}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-(--ade-line) px-4 py-2.5">
        <p role={error ? 'alert' : 'status'} className="min-w-0 flex-1">
          {error ||
            (left
              ? `충돌 ${total}곳 가운데 ${left}곳이 남았습니다.`
              : '모두 골랐습니다. 이제 합칠 수 있습니다.')}
        </p>
        <TextButton
          look="solid"
          disabled={left > 0 || isBusy || isBlocked}
          onClick={() => {
            merge(plan).catch(reportError);
          }}
        >
          <IconGitMerge size={15} aria-hidden />
          {isBusy ? '합치는 중' : 'main에 합치기'}
        </TextButton>
      </div>
    </>
  );
}

interface FileConflictsProps {
  readonly file: ConflictFile;
  readonly branch: string;
  readonly choices: MergeChoices;
  readonly onChoose: (key: string, choice: MergeChoice | null) => void;
}

function FileConflicts({
  file,
  branch,
  choices,
  onChoose,
}: FileConflictsProps) {
  const left = conflictsIn(file).filter(
    ({ key }) => !Object.hasOwn(choices, key),
  ).length;
  const language = languageOf(file.path);
  return (
    <article className="pt-5">
      <h3 className="mb-2 flex items-center gap-2 font-semibold text-(--ade-ink)">
        <FileIcon path={file.path} />
        <span className="min-w-0 flex-1 truncate">{file.path}</span>
        <span
          className={
            'shrink-0 text-(length:--ade-m) font-[400] ' +
            (left ? 'text-(--ade-warn)' : 'text-(--ade-add)')
          }
        >
          {left ? `${left}곳 남음` : '모두 고름'}
        </span>
      </h3>
      {file.kind === 'text' ? (
        file.parts.map((part, index) =>
          'lines' in part ? (
            <Plain
              key={index}
              lines={part.lines}
              language={language}
              isFirst={index === 0}
              isLast={index === file.parts.length - 1}
            />
          ) : (
            <Conflict
              key={index}
              part={part}
              branch={branch}
              language={language}
              choice={choices[conflictKey(file.path, index, part)]}
              onChoose={(choice) =>
                onChoose(conflictKey(file.path, index, part), choice)
              }
            />
          ),
        )
      ) : (
        <WholeFile
          file={file}
          branch={branch}
          choice={choices[conflictKey(file.path, 0)]}
          onChoose={(choice) => onChoose(conflictKey(file.path, 0), choice)}
        />
      )}
    </article>
  );
}

const mono =
  'font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal whitespace-pre-wrap';

function Lines({
  lines,
  language,
}: {
  readonly lines: readonly string[];
  readonly language: string;
}) {
  return lines.length ? (
    <pre className={mono}>
      <CodeText text={lines.join('\n')} language={language} />
    </pre>
  ) : (
    <p className="text-(length:--ade-m) text-(--ade-muted)">
      이 부분이 없습니다
    </p>
  );
}

/** 충돌과 상관없는 줄은 앞뒤로 세 줄씩만 보인다. */
function Plain({
  lines,
  language,
  isFirst,
  isLast,
}: {
  readonly lines: readonly string[];
  readonly language: string;
  readonly isFirst: boolean;
  readonly isLast: boolean;
}) {
  const isShort = lines.length <= 7;
  const head = isShort ? lines : isFirst ? [] : lines.slice(0, 3);
  const tail = isShort || isLast ? [] : lines.slice(-3);
  return (
    <div className="px-3 py-1.5 opacity-75">
      {head.length > 0 && <Lines lines={head} language={language} />}
      {!isShort && (
        <p className="text-(length:--ade-s) text-(--ade-muted)">
          {lines.length - head.length - tail.length}줄 생략
        </p>
      )}
      {tail.length > 0 && <Lines lines={tail} language={language} />}
    </div>
  );
}

const box = 'overflow-hidden rounded-[14px] border';

function Conflict({
  part,
  branch,
  language,
  choice,
  onChoose,
}: {
  readonly part: ConflictPart;
  readonly branch: string;
  readonly language: string;
  readonly choice?: MergeChoice;
  readonly onChoose: (choice: MergeChoice | null) => void;
}) {
  if (choice) {
    const name = {
      ours: 'main 내용을 씀',
      theirs: branch + ' 내용을 씀',
      both: '둘 다 씀',
      edit: '직접 고침',
    }[choice.kind];
    return (
      <div className={box + ' border-(--ade-line)'}>
        <Chosen name={name} onReset={() => onChoose(null)} />
        <div className="px-3 py-2">
          {choice.kind === 'edit' ? (
            <textarea
              aria-label="직접 고치기"
              rows={2}
              spellCheck={false}
              value={choice.text}
              onChange={(event) =>
                onChoose({ kind: 'edit', text: event.target.value })
              }
              className={
                mono +
                ' block field-sizing-content w-full resize-none rounded-[8px] border border-(--ade-line-strong) bg-(--ade-bg) px-2 py-1.5'
              }
            />
          ) : (
            <Lines lines={chosenLines(part, choice)} language={language} />
          )}
        </div>
      </div>
    );
  }
  const sides = [
    { kind: 'ours', name: MAIN, lines: part.ours },
    { kind: 'theirs', name: branch, lines: part.theirs },
  ] as const;
  return (
    <div className={box + ' border-(--ade-warn-line)'}>
      <div className="grid grid-cols-2 max-md:grid-cols-1">
        {sides.map(({ kind, name, lines }) => (
          <section
            key={kind}
            aria-label={name + '의 내용'}
            className="flex min-w-0 flex-col gap-2 border-(--ade-line) p-3 max-md:last:border-t md:last:border-l"
          >
            <SideName name={name} />
            <div className="flex-1">
              <Lines lines={lines} language={language} />
            </div>
            <TextButton
              look="line"
              className="self-start"
              onClick={() => onChoose({ kind })}
            >
              이 내용 쓰기
            </TextButton>
          </section>
        ))}
      </div>
      <footer className="flex gap-1 border-t border-(--ade-line) bg-(--ade-side) p-1.5">
        <TextButton onClick={() => onChoose({ kind: 'both' })}>
          둘 다 쓰기
        </TextButton>
        <TextButton
          onClick={() =>
            onChoose({
              kind: 'edit',
              text: [...part.ours, ...part.theirs].join('\n'),
            })
          }
        >
          <IconPencil size={14} aria-hidden />
          직접 고치기
        </TextButton>
      </footer>
    </div>
  );
}

function SideName({ name }: { readonly name: string }) {
  return (
    <p className="flex items-center gap-1.5 text-(length:--ade-m) text-(--ade-muted)">
      <IconGitBranch size={14} aria-hidden />
      <span className="truncate">{name}</span>
    </p>
  );
}

function Chosen({
  name,
  onReset,
}: {
  readonly name: string;
  readonly onReset: () => void;
}) {
  return (
    <p className="flex items-center gap-1.5 border-b border-(--ade-line) bg-(--ade-side) py-1 pr-1 pl-3 text-(length:--ade-m)">
      <IconCheck size={14} aria-hidden className="text-(--ade-add)" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      <TextButton onClick={onReset}>다시 고르기</TextButton>
    </p>
  );
}

/** 한쪽이 지웠거나 글이 아닌 파일은 어느 쪽을 쓸지만 고른다. */
function WholeFile({
  file,
  branch,
  choice,
  onChoose,
}: {
  readonly file: Exclude<ConflictFile, { kind: 'text' }>;
  readonly branch: string;
  readonly choice?: MergeChoice;
  readonly onChoose: (choice: MergeChoice | null) => void;
}) {
  const describe = (side: 'ours' | 'theirs') =>
    file.kind === 'deleted' && file[side] === null
      ? '이 브랜치에서 지웠습니다.'
      : file.kind === 'deleted'
        ? '이 브랜치에서 고쳤습니다.'
        : '글이 아닌 파일입니다.';
  if (choice) {
    const name = choice.kind === 'ours' ? MAIN : branch;
    return (
      <div className={box + ' border-(--ade-line)'}>
        <Chosen name={name + '의 파일을 씀'} onReset={() => onChoose(null)} />
      </div>
    );
  }
  return (
    <div
      className={
        box + ' grid grid-cols-2 border-(--ade-warn-line) max-md:grid-cols-1'
      }
    >
      {(['ours', 'theirs'] as const).map((side) => (
        <section
          key={side}
          className="grid min-w-0 content-start justify-items-start gap-2 border-(--ade-line) p-3 max-md:last:border-t md:last:border-l"
        >
          <SideName name={side === 'ours' ? MAIN : branch} />
          <p className="text-(length:--ade-m)">{describe(side)}</p>
          <TextButton look="line" onClick={() => onChoose({ kind: side })}>
            {file.kind === 'deleted' && file[side] === null
              ? '지우기'
              : '이 파일 쓰기'}
          </TextButton>
        </section>
      ))}
    </div>
  );
}
