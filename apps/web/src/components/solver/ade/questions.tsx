import type { WorkspaceSubmit } from '@project-c/contracts';
import { useEffect, useRef, useState } from 'react';
import { formatBytes } from '../practice/api';
import { DeleteTrial } from '../practice/trial-record';
import { nativeProvider } from '../practice/studio-session';
import {
  type Question,
  useConversation,
  useSession,
  useWork,
} from './ade-context';
import { useAssistant } from './assistant-icon';
import { TextButton } from './buttons';
import { Dialog } from './dialog';
import { FileIcon } from './file-icon';
import { ChangeCount } from './diff-view';
import { parseFileKey } from './file-key';
import {
  ClashDialog,
  MergeDialog,
  NewBranchDialog,
  NewTreeDialog,
} from './git-dialogs';
import { DeliverableRows } from './deliverable-rows';
import { MAIN } from './git-state';
import { activeTab, findPane, tabKey } from './layout';
import { isDirty } from './open-files';
import type { AttemptActions } from './use-attempt-actions';
import { GitFailure } from './use-git';

interface QuestionsProps {
  readonly question: Question;
  readonly actions: AttemptActions;
  readonly onClose: () => void;
}

export function Questions({ question, actions, onClose }: QuestionsProps) {
  const { dispatch, fileActions, files, layout, shells } = useWork();
  const closeFile = (path: string) => {
    dispatch({ type: 'close', key: tabKey({ kind: 'file', id: path }) });
    fileActions.forget(path);
    onClose();
  };
  // 저장하고 닫기를 누르면 저장이 끝난 뒤에 닫는다.
  const [closing, setClosing] = useState<string | null>(null);
  const isSaved = closing !== null && !isDirty(files[closing]);
  const finish = useRef(closeFile);
  useEffect(() => {
    finish.current = closeFile;
  });
  useEffect(() => {
    if (closing !== null && isSaved) {
      finish.current(closing);
    }
  }, [closing, isSaved]);

  switch (question.type) {
    case 'submit':
      return <SubmitDialog actions={actions} onClose={onClose} />;
    case 'new-tree':
      return <NewTreeDialog question={question} onClose={onClose} />;
    case 'new-branch':
      return <NewBranchDialog tree={question.tree} onClose={onClose} />;
    case 'clash':
      return <ClashDialog question={question} onClose={onClose} />;
    case 'merge':
      return <MergeDialog branch={question.branch} onClose={onClose} />;
    case 'failed':
      return (
        <Dialog
          title={question.title}
          onClose={onClose}
          actions={
            <TextButton look="solid" isLarge onClick={onClose}>
              확인
            </TextButton>
          }
        >
          <p className="text-(--ade-muted)">
            {question.error instanceof GitFailure
              ? question.error.message
              : '다시 시도해 주세요.'}
          </p>
        </Dialog>
      );
    case 'undo':
      return <UndoDialog question={question} onClose={onClose} />;
    case 'remove-session':
      return <RemoveDialog id={question.session} onClose={onClose} />;
    case 'exit':
      return <ExitDialog actions={actions} onClose={onClose} />;
    case 'close-file': {
      const { path } = question;
      const file = files[path];
      return (
        <Dialog
          title="저장하지 않은 내용이 있습니다"
          onClose={onClose}
          actions={
            <>
              <TextButton isLarge onClick={onClose}>
                계속 고치기
              </TextButton>
              <TextButton look="danger" isLarge onClick={() => closeFile(path)}>
                저장하지 않고 닫기
              </TextButton>
              <TextButton
                look="solid"
                isLarge
                disabled={closing !== null && !file?.error}
                onClick={() => {
                  setClosing(path);
                  fileActions.save(path);
                }}
              >
                저장하고 닫기
              </TextButton>
            </>
          }
        >
          <p className="text-(--ade-muted)">
            {parseFileKey(path).path}에서 고친 내용이 저장되지 않았습니다.
          </p>
          {file?.error && <p role="alert">{file.error}</p>}
        </Dialog>
      );
    }
    case 'delete-file': {
      const { path } = question;
      return (
        <Dialog
          title="파일을 지울까요?"
          onClose={onClose}
          actions={
            <>
              <TextButton look="line" isLarge onClick={onClose}>
                취소
              </TextButton>
              <TextButton
                look="solid"
                isLarge
                onClick={() => {
                  // 한 번도 저장하지 않은 새 파일은 서버에 없다. 저장하는 중이면 곧 생긴다.
                  if (files[path]?.saved !== null || files[path].writing) {
                    fileActions.remove(path);
                  }
                  closeFile(path);
                }}
              >
                지우기
              </TextButton>
            </>
          }
        >
          <p className="break-all">{parseFileKey(path).path}</p>
          <p className="text-(--ade-muted)">지운 파일은 되돌릴 수 없습니다.</p>
        </Dialog>
      );
    }
    case 'close-terminal':
      return (
        <Dialog
          title="명령을 멈추고 닫을까요?"
          onClose={onClose}
          actions={
            <>
              <TextButton look="line" isLarge onClick={onClose}>
                취소
              </TextButton>
              <TextButton
                look="solid"
                isLarge
                onClick={() => {
                  shells.close(question.id);
                  dispatch({
                    type: 'close',
                    key: tabKey({ kind: 'terminal', id: question.id }),
                  });
                  onClose();
                }}
              >
                멈추고 닫기
              </TextButton>
            </>
          }
        >
          <p className="text-(--ade-muted)">이 터미널에서 실행 중입니다.</p>
          {shells.find(question.id)?.command && (
            <p className="rounded-[9px] bg-(--ade-raise) px-3 py-2 font-mono text-(length:--ade-mono)">
              {shells.find(question.id)?.command}
            </p>
          )}
        </Dialog>
      );
    case 'close-pane': {
      const pane = findPane(layout, question.pane);
      const tab = activeTab(pane);
      return (
        <Dialog
          title="이 칸을 닫을까요?"
          onClose={onClose}
          actions={
            <>
              <TextButton look="line" isLarge onClick={onClose}>
                취소
              </TextButton>
              <TextButton
                look="solid"
                isLarge
                onClick={() => {
                  dispatch({ type: 'close-pane', pane: question.pane });
                  onClose();
                }}
              >
                칸 닫기
              </TextButton>
            </>
          }
        >
          <p className="text-(--ade-muted)">
            열려 있는 탭 {pane.tabs.length}개는 옆 칸으로 옮깁니다. 동작 중인
            AI와 명령은 멈추지 않습니다.
          </p>
          {tab?.kind === 'file' && (
            <p className="flex items-center gap-2">
              <FileIcon path={tab.id} />
              {parseFileKey(tab.id).path}
            </p>
          )}
        </Dialog>
      );
    }
    default:
      throw new Error(`처리하지 않은 물음: ${question satisfies never}`);
  }
}

function UndoDialog({
  question: { session: id, requestId },
  onClose,
}: {
  readonly question: Extract<Question, { type: 'undo' }>;
  readonly onClose: () => void;
}) {
  const { send, drafts, changeDraft, openSession } = useWork();
  const found = useSession(id);
  const turns = found?.turns ?? [];
  const at = turns.findIndex((turn) => turn.requestId === requestId);
  const turn = turns.at(at);
  if (!found || at < 0 || !turn) {
    return null;
  }
  const later = turns.length - at - 1;
  // 여러 요청이 같은 파일을 고쳤을 수 있어 경로마다 한 번만 보인다.
  const changed = new Map(
    turns
      .slice(at)
      .flatMap((item) =>
        item.requestId ? (found.session.works[item.requestId] ?? null) : null,
      )
      .filter((work) => work && !work.isCopied)
      .flatMap((work) => work?.files ?? [])
      .map((file) => [file.path, file]),
  );
  const hasDraft = !!drafts[id]?.text;
  return (
    <Dialog
      title="이 요청 전으로 되돌릴까요?"
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            취소
          </TextButton>
          <TextButton
            look="solid"
            isLarge
            onClick={() => {
              if (
                send({ type: 'session.undo', data: { session: id, requestId } })
              ) {
                if (!hasDraft) {
                  changeDraft(id, (draft) => ({
                    ...draft,
                    text: turn.text,
                    files: turn.files,
                  }));
                }
                openSession(id);
              }
              onClose();
            }}
          >
            되돌리기
          </TextButton>
        </>
      }
    >
      <p className="line-clamp-3 rounded-[9px] bg-(--ade-raise) px-3 py-2 whitespace-pre-wrap">
        {turn.text || turn.files.join(', ')}
      </p>
      <p className="text-(--ade-muted)">
        이 요청과 답{later > 0 ? `, 그 뒤의 요청 ${later}개가` : '이'} 대화에서
        사라집니다.{hasDraft ? '' : ' 요청은 입력창에 다시 넣어 둡니다.'} 사라진
        대화도 평가 기록에는 남습니다.
      </p>
      {changed.size > 0 && (
        <div>
          <p className="text-(--ade-muted)">
            AI가 고친 파일 {changed.size}개를 고치기 전으로 돌립니다. 그 뒤에
            다시 고친 파일과 명령이 바꾼 파일은 그대로 둡니다.
          </p>
          <ul className="mt-1.5 grid max-h-48 gap-1 overflow-y-auto text-(length:--ade-m)">
            {[...changed.values()].map((file) => (
              <li key={file.path} className="flex items-center gap-2">
                <FileIcon path={file.path} />
                <span className="min-w-0 flex-1 truncate">{file.path}</span>
                {file.added !== undefined && (
                  <ChangeCount added={file.added} removed={file.removed} />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Dialog>
  );
}

function RemoveDialog({
  id,
  onClose,
}: {
  readonly id: string;
  readonly onClose: () => void;
}) {
  const { send, dispatch, createSession } = useWork();
  const { sessions } = useConversation();
  const found = useSession(id);
  return (
    <Dialog
      title="세션을 지울까요?"
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            취소
          </TextButton>
          <TextButton
            look="solid"
            isLarge
            onClick={() => {
              if (send({ type: 'session.remove', data: { session: id } })) {
                // 쓸 수 있는 세션이 하나는 있어야 한다.
                if (sessions.length === 1) {
                  createSession();
                }
                dispatch({
                  type: 'close',
                  key: tabKey({ kind: 'session', id }),
                });
              }
              onClose();
            }}
          >
            지우기
          </TextButton>
        </>
      }
    >
      <p>{found?.title}</p>
      <p className="text-(--ade-muted)">
        목록에서 사라지고 다시 열 수 없습니다. AI가 고친 파일은 그대로 있고,
        대화 기록은 평가에 쓰입니다.
      </p>
    </Dialog>
  );
}

interface AttemptDialogProps {
  readonly actions: AttemptActions;
  readonly onClose: () => void;
}

function SubmitDialog({ actions, onClose }: AttemptDialogProps) {
  const { lists, files, fileActions, attempt, showRight, git, deliverables } =
    useWork();
  const list = lists[MAIN] ?? [];
  const bytes = list.reduce((sum, file) => sum + file.size, 0);
  const unsaved = Object.values(files).filter(
    (file) => isDirty(file) || (attempt.trial && file.writing),
  );
  const trees = git.state?.trees ?? [];
  const main = trees.find((tree) => tree.branch === MAIN);
  const loose = main?.changes.length ?? 0;
  // main에 들어가지 않은 일이 있는 브랜치. 커밋하지 않은 것도 제출되지 않는다.
  const apart = (git.state?.branches ?? [])
    .map((branch) => branch.name)
    .filter(
      (name) =>
        name !== MAIN &&
        (git.state?.merges.some(
          (merge) => merge.branch === name && merge.files > 0,
        ) ||
          trees.some((tree) => tree.branch === name && tree.changes.length)),
    );
  const [choice, setChoice] = useState<WorkspaceSubmit>({
    stopActiveRun: false,
    confirmWarnings: false,
  });
  const [warning, setWarning] = useState('');
  const [isOversize, setIsOversize] = useState(bytes > attempt.submissionLimit);
  if (isOversize) {
    return (
      <Dialog
        title="제출할 파일을 줄여 주세요"
        onClose={onClose}
        actions={
          <TextButton
            look="solid"
            isLarge
            onClick={() => {
              onClose();
              showRight('files');
            }}
          >
            파일 확인하기
          </TextButton>
        }
      >
        <p className="text-(--ade-muted)">
          전체 {formatBytes(attempt.submissionLimit)}, 파일당 100MB까지 제출할
          수 있습니다.{' '}
          {!attempt.trial &&
            '시간이 끝나면 한도 안에서 저장된 마지막 사본을 제출합니다.'}
        </p>
      </Dialog>
    );
  }
  async function submit() {
    const result = await actions.submit(choice);
    if (result.type === 'confirm') {
      setChoice(result.choice);
      setWarning(result.message);
    } else if (result.type === 'oversize') {
      setIsOversize(true);
    } else {
      onClose();
    }
  }
  return (
    <Dialog
      title="제출할까요?"
      onClose={actions.isBusy ? undefined : onClose}
      actions={
        <>
          <TextButton
            look="line"
            isLarge
            disabled={actions.isBusy}
            onClick={onClose}
          >
            계속 풀기
          </TextButton>
          <TextButton
            look="solid"
            isLarge
            disabled={actions.isBusy || (!!attempt.trial && unsaved.length > 0)}
            onClick={() => {
              submit().catch(reportError);
            }}
          >
            {actions.isBusy
              ? '확인하는 중'
              : choice.stopActiveRun
                ? '작업을 멈추고 제출'
                : warning
                  ? '그대로 제출'
                  : '제출하기'}
          </TextButton>
        </>
      }
    >
      <p className="text-(--ade-muted)">
        제출하면 파일과 대화를 더 바꿀 수 없습니다.{' '}
        {main?.id === MAIN || !git.state
          ? `작업 폴더의 파일 ${list.length}개(${formatBytes(bytes)})를 제출합니다.`
          : 'main 브랜치의 파일을 제출합니다.'}
      </p>
      {unsaved.length > 0 && (
        <div className="rounded-[10px] bg-(--ade-raise) p-3">
          <p className="flex items-center gap-2">
            <span className="flex-1">
              {attempt.trial
                ? `파일 ${unsaved.length}개를 저장한 뒤 제출할 수 있어요.`
                : `저장하지 않은 파일 ${unsaved.length}개는 제출되지 않습니다.`}
            </span>
            <TextButton
              look="line"
              onClick={() => {
                for (const file of unsaved) {
                  fileActions.save(file.path);
                }
              }}
            >
              모두 저장
            </TextButton>
          </p>
          <ul className="mt-1.5 grid gap-1 text-(length:--ade-m)">
            {unsaved.map((file) => (
              <li key={file.path} className="flex items-center gap-2">
                <FileIcon path={file.path} />
                <span className="truncate">{parseFileKey(file.path).path}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {deliverables.length > 0 && (
        <div className="-mx-2">
          <DeliverableRows />
        </div>
      )}
      {loose > 0 && (
        <p className="text-(--ade-muted)">
          main에서 커밋하지 않은 파일 {loose}개도 지금 내용 그대로 제출됩니다.
          커밋 이력에는 남지 않습니다.
        </p>
      )}
      {apart.length > 0 && (
        <p role="alert" className="text-(--ade-warn)">
          main에 합치지 않은 변경은 제출되지 않습니다: {apart.join(', ')}
        </p>
      )}
      {warning && (
        <p role="alert" className="text-(--ade-warn)">
          {warning}
        </p>
      )}
    </Dialog>
  );
}

function ExitDialog({ actions, onClose }: AttemptDialogProps) {
  const { attempt, files } = useWork();
  const { link } = useConversation();
  const { provider } = useAssistant();
  const [isAbandoning, setIsAbandoning] = useState(false);
  const hasUnsaved = Object.values(files).some(
    (file) => isDirty(file) || (attempt.trial && file.writing),
  );
  if (isAbandoning) {
    return (
      <Dialog
        title="응시를 포기할까요?"
        onClose={onClose}
        actions={
          <>
            <TextButton look="line" isLarge onClick={onClose}>
              계속 풀기
            </TextButton>
            <TextButton
              look="danger"
              isLarge
              disabled={actions.isBusy}
              onClick={() => {
                actions.abandon().then(onClose, reportError);
              }}
            >
              포기하고 삭제
            </TextButton>
          </>
        }
      >
        <p className="text-(--ade-muted)">
          파일과 대화, 행동 기록이 삭제됩니다. 이 응시는 이어서 풀 수 없습니다.
        </p>
      </Dialog>
    );
  }
  return (
    <Dialog
      title="작업 공간에서 나갈까요?"
      onClose={onClose}
      actions={
        <>
          <TextButton look="line" isLarge onClick={onClose}>
            계속 풀기
          </TextButton>
          {attempt.trial ? (
            <DeleteTrial attempt={attempt} />
          ) : (
            <TextButton
              look="danger"
              isLarge
              onClick={() => setIsAbandoning(true)}
            >
              응시 포기
            </TextButton>
          )}
          <TextButton
            look="solid"
            isLarge
            disabled={
              actions.isBusy ||
              !link.connected ||
              (!!attempt.trial && hasUnsaved)
            }
            onClick={() => {
              actions.leave().then(onClose, reportError);
            }}
          >
            임시로 나가기
          </TextButton>
        </>
      }
    >
      <p className="text-(--ade-muted)">
        {attempt.trial ? (
          '파일과 대화를 저장하고 실행 중인 프로그램을 종료해요. 나가도 풀이 시간은 계속 흘러요. 마감 전까지 같은 브라우저에서 이어 풀 수 있고, 마감되면 저장한 파일을 자동 제출해요.'
        ) : (
          <>
            {nativeProvider(provider)
              ? '파일을 보관하고 나갑니다. CLI 화면은 보관하지 않습니다.'
              : '파일과 대화를 보관하고 나갑니다.'}{' '}
            풀이 시간은 계속 흐르고, 10분 동안 돌아오지 않으면 자동으로
            제출됩니다.
          </>
        )}
      </p>
      {hasUnsaved && (
        <p role="alert" className="text-(--ade-warn)">
          {attempt.trial
            ? '저장되지 않은 파일이 있어요. 편집기로 돌아가 저장 상태를 확인해 주세요.'
            : '저장하지 않은 편집 내용은 보관되지 않습니다.'}
        </p>
      )}
    </Dialog>
  );
}
