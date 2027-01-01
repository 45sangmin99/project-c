import {
  IconArrowBackUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconFileDiff,
  IconGitBranch,
  IconGitFork,
  IconMessageCircle,
  IconPhoto,
  IconX,
} from '@tabler/icons-react';
import { memo, useEffect, useState } from 'react';
import { useTreeFiles, useWork, useWorkTree } from './ade-context';
import { IconButton, TextButton } from './buttons';
import { ChangeCount } from './diff-view';
import { FileIcon } from './file-icon';
import { treeName } from './git-state';
import { MarkdownText } from './markdown';
import { MenuButton } from './menu-button';
import type { ChangedFile, Session, Work } from './sessions-state';
import { StepList } from './step-list';
import type { Turn } from './turns';

interface TurnViewProps {
  readonly session: string;
  readonly turn: Turn;
  readonly work?: Work;
  readonly isActive: boolean;
  /** 이 세션의 AI가 일하는 중인지. 그동안은 되돌릴 수 없다. */
  readonly isBusy: boolean;
  readonly partial: string;
  readonly retry: Session['retry'];
  readonly hasDivider: boolean;
  /** 앞 요청과 일하는 자리가 달라졌으면 새 자리 */
  readonly movedTo?: string;
}

export const TurnView = memo(function TurnView({
  session,
  turn,
  work,
  isActive,
  isBusy,
  partial,
  retry,
  hasDivider,
  movedTo,
}: TurnViewProps) {
  const steps = work?.steps ?? [];
  const files = work?.files ?? [];
  return (
    <section data-turn={turn.key} className="group/turn min-w-0">
      {movedTo && (
        <p className="mb-8 flex items-center justify-center gap-1.5 text-(length:--ade-s) text-(--ade-muted)">
          <IconGitBranch size={13} aria-hidden />
          여기부터 {movedTo}에서 작업합니다
        </p>
      )}
      {(turn.text || turn.files.length > 0) && <Asked turn={turn} />}
      {(isActive || steps.length > 0) && (
        <Steps session={session} work={work} isActive={isActive} />
      )}
      {turn.answers.map((answer, index) => (
        <div key={index} className="mt-3">
          <MarkdownText text={answer} />
        </div>
      ))}
      {partial && (
        <div className="mt-3">
          <MarkdownText text={partial} />
        </div>
      )}
      {retry && (
        <p
          role="status"
          className="mt-3 text-(length:--ade-m) text-(--ade-warn)"
        >
          모델이 답하지 않아 다시 시도하고 있습니다. {retry.attempt}번째
          {retry.max ? ` / 최대 ${retry.max}번` : ''}
        </p>
      )}
      {!isActive && files.length > 0 && <Files files={files} />}
      {work?.outcome === 'cancelled' && (
        <p className="mt-3 text-(length:--ade-m) text-(--ade-muted)">
          작업을 멈췄습니다.
        </p>
      )}
      {work?.outcome === 'provider' && (
        <p role="alert" className="mt-3 text-(length:--ade-m) text-(--ade-del)">
          모델에서 오류가 나 답을 끝내지 못했습니다. 다시 요청해 주세요.
        </p>
      )}
      {!isActive && (
        <Actions
          session={session}
          turn={turn}
          isBusy={isBusy}
          canChange={work !== undefined}
        />
      )}
      {hasDivider && (
        <p className="mt-6 border-t border-(--ade-line) pt-3 text-(length:--ade-s) text-(--ade-muted)">
          여기까지가 복구한 이전 대화입니다.
        </p>
      )}
    </section>
  );
});

function Asked({ turn }: { readonly turn: Turn }) {
  const { open } = useTreeFiles();
  return (
    <div className="ml-auto w-fit max-w-[85%] rounded-[16px] bg-(--ade-raise) px-3.5 py-2.5">
      {(turn.files.length > 0 || turn.images > 0) && (
        <div className="mb-1.5 flex flex-wrap gap-1.5 last:mb-0">
          {turn.images > 0 && (
            <span className="flex h-6.5 items-center gap-1.5 rounded-[8px] border border-(--ade-line-strong) bg-(--ade-bg) px-2 text-(length:--ade-s)">
              <IconPhoto size={14} aria-hidden />
              이미지 {turn.images}장
            </span>
          )}
          {turn.files.map((path) => (
            <button
              key={path}
              type="button"
              onClick={() => open(path, true)}
              className="flex h-6.5 max-w-full items-center gap-1.5 rounded-[8px] border border-(--ade-line-strong) bg-(--ade-bg) px-2 text-(length:--ade-s)"
            >
              <FileIcon path={path} />
              <span className="truncate">{path}</span>
            </button>
          ))}
        </div>
      )}
      {turn.text && <p className="whitespace-pre-wrap">{turn.text}</p>}
    </div>
  );
}

function Steps({
  session,
  work,
  isActive,
}: {
  readonly session: string;
  readonly work?: Work;
  readonly isActive: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { startedAt, endedAt, steps = [] } = work ?? {};
  const agents = steps.filter((step) => step.tool === 'subagent').length;
  const label =
    (startedAt && endedAt
      ? `${Math.max(1, Math.round((endedAt - startedAt) / 1000))}초 동안 작업`
      : `작업 ${steps.length}단계`) +
    (agents ? `, 하위 에이전트 ${agents}개` : '');
  return (
    <div className="mt-3.5">
      {!isActive && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-1 text-(length:--ade-m) text-(--ade-muted) hover:text-(--ade-ink)"
        >
          {label}
          {isOpen ? (
            <IconChevronDown size={14} aria-hidden />
          ) : (
            <IconChevronRight size={14} aria-hidden />
          )}
        </button>
      )}
      {(isActive || isOpen) && (
        <div className="mt-1">
          <StepList session={session} steps={steps} />
        </div>
      )}
      {isActive && <Working startedAt={startedAt} />}
    </div>
  );
}

function Working({ startedAt }: { readonly startedAt?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <p
      role="status"
      className="flex min-h-7 items-center gap-2 text-(length:--ade-m) text-(--ade-muted)"
    >
      <span className="mx-1 size-2 animate-pulse rounded-full bg-(--ade-run)" />
      동작 중
      {startedAt && (
        <span aria-hidden className="tabular-nums">
          {Math.max(0, Math.round((now - startedAt) / 1000))}초
        </span>
      )}
    </p>
  );
}

/** 이 요청에서 AI가 고친 파일 */
function Files({ files }: { readonly files: readonly ChangedFile[] }) {
  const { git, showRight } = useWork();
  const { open } = useTreeFiles();
  const sum = (key: 'added' | 'removed') =>
    files.reduce((total, file) => total + (file[key] ?? 0), 0);
  return (
    <div className="mt-3.5 rounded-[14px] border border-(--ade-line) bg-(--ade-side) p-2">
      <p className="flex items-center gap-2 px-2 py-1 font-medium">
        파일 {files.length}개 변경
        <ChangeCount added={sum('added')} removed={sum('removed')} />
        <span className="flex-1" />
        {git.state && (
          <TextButton onClick={() => showRight('changes')}>
            <IconFileDiff size={15} aria-hidden />
            변경 보기
          </TextButton>
        )}
      </p>
      {files.map((file) => (
        <button
          key={file.path}
          type="button"
          onClick={() => open(file.path, true)}
          className="flex min-h-7.5 w-full items-center gap-2 rounded-[8px] px-2 text-left text-(length:--ade-m) hover:bg-(--ade-hover)"
        >
          <FileIcon path={file.path} />
          <span className="min-w-0 flex-1 truncate">{file.path}</span>
          <span className="text-(length:--ade-s)">
            {file.added === undefined ? (
              '글이 아닌 파일'
            ) : (
              <ChangeCount added={file.added} removed={file.removed} />
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

function Actions({
  session,
  turn,
  isBusy,
  canChange,
}: {
  readonly session: string;
  readonly turn: Turn;
  readonly isBusy: boolean;
  /** 지금 작업 공간에서 한 요청인지. 복구하기 전의 요청은 되돌리거나 포크할 수 없다. */
  readonly canChange: boolean;
}) {
  const { can, ask, createSession, isBlocked, git } = useWork();
  const { tree } = useTreeFiles();
  const branch = useWorkTree(tree)?.branch;
  const { requestId, answers } = turn;
  if (!answers.length && !canChange) {
    return null;
  }
  return (
    <div className="mt-1 -ml-1.5 flex opacity-0 group-focus-within/turn:opacity-100 group-hover/turn:opacity-100 [@media(hover:none)]:opacity-100">
      {answers.length > 0 && <CopyButton text={answers.join('\n\n')} />}
      {canChange && requestId && can('undo') && (
        <IconButton
          name="되돌리기"
          disabled={isBlocked || isBusy}
          reason={isBusy ? 'AI가 동작을 마치면 되돌릴 수 있습니다.' : undefined}
          onClick={() => ask({ type: 'undo', session, requestId })}
        >
          <IconArrowBackUp size={16} />
        </IconButton>
      )}
      {canChange && requestId && can('fork') && (
        <MenuButton
          name="포크"
          disabled={isBlocked}
          className="grid size-7.5 place-items-center rounded-[8px] text-(--ade-muted) hover:bg-(--ade-hover) hover:text-(--ade-ink) aria-expanded:bg-(--ade-hover)"
          entries={[
            {
              label: '같은 워크트리에서 이어 가기',
              note: git.state ? treeName(tree) : undefined,
              icon: <IconMessageCircle size={16} />,
              onSelect: () => createSession({ from: { session, requestId } }),
            },
            ...(git.state
              ? [
                  {
                    label: '새 워크트리에서 이어 가기',
                    note: '파일과 브랜치를 따로 둡니다',
                    icon: <IconGitBranch size={16} />,
                    onSelect: () =>
                      ask({
                        type: 'new-tree',
                        from: branch ?? undefined,
                        onMade: (made) =>
                          createSession({
                            from: { session, requestId },
                            tree: made,
                          }),
                      }),
                  },
                ]
              : []),
          ]}
        >
          <IconGitFork size={16} aria-hidden />
        </MenuButton>
      )}
    </div>
  );
}

function CopyButton({ text }: { readonly text: string }) {
  const [result, setResult] = useState<'done' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) {
      return;
    }
    const timer = setTimeout(() => setResult(null), 1500);
    return () => clearTimeout(timer);
  }, [result]);
  const Icon =
    result === 'done' ? IconCheck : result === 'failed' ? IconX : IconCopy;
  return (
    <>
      <IconButton
        name="복사"
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => setResult('done'),
            () => setResult('failed'),
          );
        }}
      >
        <Icon size={16} />
      </IconButton>
      <span role="status" className="visually-hidden">
        {result === 'done'
          ? '복사했습니다'
          : result === 'failed'
            ? '복사하지 못했습니다'
            : ''}
      </span>
    </>
  );
}
