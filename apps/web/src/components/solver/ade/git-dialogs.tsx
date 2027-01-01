import { IconGitMerge } from '@tabler/icons-react';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { type Question, useWork, useWorkTree } from './ade-context';
import { TextButton } from './buttons';
import { ChangeCount } from './diff-view';
import { Dialog } from './dialog';
import { FileIcon } from './file-icon';
import {
  checkBranch,
  type GitState,
  MAIN,
  suggestBranch,
  treeName,
} from './git-state';
import { GitFailure, type MergePlan } from './use-git';

const describe = (error: unknown) =>
  error instanceof GitFailure
    ? error.message
    : '처리하지 못했습니다. 다시 시도해 주세요.';

interface NameDialogProps {
  readonly title: string;
  readonly text: string;
  readonly state: GitState;
  /** 만들 폴더의 이름을 함께 보일지 */
  readonly hasFolder?: boolean;
  readonly onSubmit: (name: string) => Promise<void>;
  readonly onClose: () => void;
}

function NameDialog({
  title,
  text,
  state,
  hasFolder = false,
  onSubmit,
  onClose,
}: NameDialogProps) {
  const formId = useId();
  const noteId = useId();
  const [name, setName] = useState(() => suggestBranch(state));
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const wrong = checkBranch(name.trim(), state);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (wrong || isBusy) {
      return;
    }
    setIsBusy(true);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (failure) {
      setError(describe(failure));
      setIsBusy(false);
    }
  }
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            취소
          </TextButton>
          <TextButton
            look="solid"
            isLarge
            type="submit"
            form={formId}
            disabled={!!wrong || isBusy}
          >
            {isBusy ? '만드는 중' : '만들기'}
          </TextButton>
        </>
      }
    >
      <p className="text-(--ade-muted)">{text}</p>
      <form
        id={formId}
        onSubmit={(event) => {
          submit(event).catch(reportError);
        }}
      >
        <label className="grid gap-1.5 text-(length:--ade-m)">
          브랜치 이름
          <input
            ref={(node) => node?.focus()}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-describedby={noteId}
            aria-invalid={!!wrong}
            value={name}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setName(event.target.value);
              setError('');
            }}
            className="h-9.5 rounded-[9px] border border-(--ade-line-strong) bg-(--ade-bg) px-3 [font-family:inherit] text-(length:--ade-l)"
          />
        </label>
        <p
          id={noteId}
          role={error ? 'alert' : undefined}
          className="mt-1.5 text-(length:--ade-s) text-(--ade-muted)"
        >
          {error ||
            wrong ||
            (hasFolder
              ? `폴더: /worktrees/${name.trim().replaceAll('/', '-')}`
              : '')}
        </p>
      </form>
    </Dialog>
  );
}

interface GitDialogProps {
  readonly onClose: () => void;
}

/** 새 워크트리는 커밋한 파일로만 시작한다. */
export function NewTreeDialog({
  question: { from = MAIN, onMade },
  onClose,
}: GitDialogProps & {
  readonly question: Extract<Question, { type: 'new-tree' }>;
}) {
  const { git } = useWork();
  const { state } = git;
  if (!state) {
    return null;
  }
  const left =
    state.trees.find((tree) => tree.branch === from)?.changes.length ?? 0;
  return (
    <NameDialog
      title="새 워크트리"
      hasFolder
      state={state}
      text={`${from}에 커밋한 파일로 시작합니다.${left ? ` 커밋하지 않은 파일 ${left}개는 따라오지 않습니다.` : ''} 여기서 고친 내용은 합치기 전까지 main에 들어가지 않습니다.`}
      onSubmit={async (name) => onMade(await git.createTree(name, from))}
      onClose={onClose}
    />
  );
}

export function NewBranchDialog({
  tree,
  onClose,
}: GitDialogProps & { readonly tree: string }) {
  const { git } = useWork();
  const current = useWorkTree(tree);
  const left = current?.changes.length ?? 0;
  return (
    git.state && (
      <NameDialog
        title="새 브랜치"
        state={git.state}
        text={`${current?.branch ?? '지금 커밋'}의 마지막 커밋에서 갈라집니다.${left ? ` 커밋하지 않은 파일 ${left}개는 새 브랜치로 따라옵니다.` : ''}`}
        onSubmit={(name) => git.createBranch(tree, name)}
        onClose={onClose}
      />
    )
  );
}

/** 커밋하지 않은 변경이 겹치면 먼저 커밋하고 바꾼다. 저절로 커밋하거나 치워 두지 않는다. */
export function ClashDialog({
  question: { tree, branch, files },
  onClose,
}: GitDialogProps & {
  readonly question: Extract<Question, { type: 'clash' }>;
}) {
  const { git } = useWork();
  const formId = useId();
  const current = useWorkTree(tree);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const changes = current?.changes ?? [];
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!message.trim() || isBusy) {
      return;
    }
    setIsBusy(true);
    try {
      if (changes.length) {
        await git.commit(
          tree,
          message.trim(),
          changes.map((file) => file.path),
        );
      }
      const left = await git.switchBranch(tree, branch);
      if (left.length) {
        throw new GitFailure('GIT');
      }
      onClose();
    } catch (failure) {
      setError(describe(failure));
      setIsBusy(false);
    }
  }
  return (
    <Dialog
      title="먼저 커밋해야 합니다"
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            취소
          </TextButton>
          <TextButton
            look="solid"
            isLarge
            type="submit"
            form={formId}
            disabled={!message.trim() || isBusy}
          >
            {isBusy ? '바꾸는 중' : '커밋하고 바꾸기'}
          </TextButton>
        </>
      }
    >
      <p className="text-(--ade-muted)">
        커밋하지 않은 변경이 {branch}의 파일과 겹쳐서 브랜치를 바꿀 수 없습니다.
      </p>
      <ul className="grid max-h-48 gap-1 overflow-y-auto text-(length:--ade-m)">
        {changes.map((file) => (
          <li key={file.path} className="flex items-center gap-2">
            <FileIcon path={file.path} />
            <span className="min-w-0 flex-1 truncate">{file.path}</span>
            {files.includes(file.path) && (
              <span className="shrink-0 text-(--ade-warn)">겹침</span>
            )}
            <ChangeCount added={file.added} removed={file.removed} />
          </li>
        ))}
      </ul>
      <form
        id={formId}
        onSubmit={(event) => {
          submit(event).catch(reportError);
        }}
      >
        <label className="grid gap-1.5 text-(length:--ade-m)">
          {current?.branch}에 남길 커밋 메시지
          <input
            ref={(node) => node?.focus()}
            maxLength={200}
            autoComplete="off"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="h-9.5 rounded-[9px] border border-(--ade-line-strong) bg-(--ade-bg) px-3 [font-family:inherit] text-(length:--ade-l)"
          />
        </label>
        {error && (
          <p
            role="alert"
            className="mt-1.5 text-(length:--ade-s) text-(--ade-del)"
          >
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function MergeDialog({
  branch,
  onClose,
}: GitDialogProps & { readonly branch: string }) {
  const { git, showTree, showRight, dispatch } = useWork();
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [dirty, setDirty] = useState<readonly string[]>([]);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const { plan: readPlan, state } = git;
  useEffect(() => {
    let isGone = false;
    readPlan(branch).then(
      (next) => !isGone && setPlan(next),
      (failure: unknown) => !isGone && setError(describe(failure)),
    );
    return () => {
      isGone = true;
    };
    // 창을 열 때 한 번 읽는다. 그사이 바뀌면 서버가 합치지 않고 알려 준다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch]);
  const source = state?.trees.find((tree) => tree.branch === branch);
  const loose = source?.changes.length ?? 0;
  async function merge(target: MergePlan) {
    if (target.files.length) {
      // 창을 연 사이에 main이 바뀌어 충돌이 생겼다.
      dispatch({ type: 'open', tab: { kind: 'merge', id: branch } });
      onClose();
      return;
    }
    setIsBusy(true);
    try {
      const left = await git.merge(target, undefined);
      if (left.length) {
        setDirty(left);
      } else {
        showTree(state?.trees.find((tree) => tree.branch === MAIN)?.id ?? MAIN);
        onClose();
      }
    } catch (failure) {
      setError(describe(failure));
    } finally {
      setIsBusy(false);
    }
  }
  const holder = state?.trees.find((tree) => tree.branch === MAIN)?.id ?? MAIN;
  const paths = dirty.length ? dirty : (plan?.paths ?? []);
  return (
    <Dialog
      title={
        dirty.length ? 'main의 변경을 먼저 커밋해 주세요' : 'main에 합칠까요?'
      }
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            취소
          </TextButton>
          {dirty.length ? (
            <TextButton
              look="solid"
              isLarge
              onClick={() => {
                showTree(holder);
                showRight('changes');
                onClose();
              }}
            >
              main의 변경 보기
            </TextButton>
          ) : (
            <TextButton
              look="solid"
              isLarge
              disabled={!plan || isBusy}
              onClick={() => {
                if (plan) {
                  merge(plan).catch(reportError);
                }
              }}
            >
              <IconGitMerge size={15} aria-hidden />
              {isBusy ? '합치는 중' : '합치기'}
            </TextButton>
          )}
        </>
      }
    >
      <p className="text-(--ade-muted)">
        {dirty.length
          ? `${treeName(holder)}에 커밋하지 않은 변경이 있어서 합치면 덮어쓰게 됩니다.`
          : `${branch}에 커밋한 파일을 합칩니다.${loose ? ` 커밋하지 않은 파일 ${loose}개는 빠집니다.` : ''}`}
      </p>
      <ul className="grid max-h-56 gap-1 overflow-y-auto text-(length:--ade-m)">
        {paths.map((path) => (
          <li key={path} className="flex items-center gap-2">
            <FileIcon path={path} />
            <span className="truncate">{path}</span>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-(--ade-del)">
          {error}
        </p>
      )}
    </Dialog>
  );
}
