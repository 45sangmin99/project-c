'use client';

import {
  createdSchema,
  MAX_HIDDEN_FILES,
  MAX_STARTER_FILES,
  ATTACHMENT_LIMIT,
} from '@project-c/contracts';
import {
  IconEye,
  IconEyeOff,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { useEffect, useState, type ReactNode } from 'react';
import { formatKoreanDay, formatKoreanTime } from '@/lib/korean-time';
import { sendJson } from '@/lib/send-json';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { Icon } from '../ui/icon';
import { ActionRow, BackLink } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import {
  EMPTY_CONTENT,
  type AuthoredProblem,
  type HiddenFileKind,
  type ProblemContent,
} from './authored-problem';
import { ConditionFields } from './condition-fields';
import { checkContent, markStale, NEW_CHECKS } from './content-checks';
import { EditorSummary } from './editor-summary';
import { focusField } from './focus-field';
import {
  FIELD_IDS,
  findMissingFields,
  getAddFileId,
  getPlaceFieldId,
  HIDDEN_FILE_KINDS,
} from './missing-fields';
import { ProblemFiles } from './problem-files';
import { getProgress, type EditorProgress } from './progress';
import { ReviewNotes } from './review-notes';
import { ShownFields } from './shown-fields';
import { VerifyChecks } from './verify-checks';
import { uploadFile } from './upload-file';
import { PublicationPanel } from './publication-panel';

/** 고치면 AI 고객의 답을 다시 확인해야 하는 내용 */
const CLIENT_FIELDS = ['client', 'scene', 'request', 'conditions'] as const;

/** 고치면 채점기를 다시 확인해야 하는 내용 */
const GRADER_FIELDS = ['starterFiles', 'hiddenFiles'] as const;

function isSameContent(a: ProblemContent, b: ProblemContent): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function formatFileNote({ size }: File): string {
  const kilobytes = Math.max(1, Math.ceil(size / 1024));
  return `${kilobytes.toLocaleString('ko-KR')}KB, 아직 올리지 않음`;
}

/** 같은 이름의 파일을 다시 고르면 바꿔 넣는다. */
function mergeFiles<Item extends { readonly path: string }>(
  files: readonly Item[],
  added: readonly Item[],
): readonly Item[] {
  const addedPaths = new Set(added.map(({ path }) => path));
  return [...files.filter(({ path }) => !addedPaths.has(path)), ...added];
}

interface ProblemEditorProps {
  readonly catalog?: boolean;
  /** 새 문제를 만들 때는 null이다. */
  readonly problem: AuthoredProblem | null;
}

export function ProblemEditor({
  problem,
  catalog = false,
}: ProblemEditorProps) {
  const [uploading, setUploading] = useState('');
  const initialContent = problem?.content ?? EMPTY_CONTENT;
  const [content, setContent] = useState(initialContent);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [savedAt, setSavedAt] = useState(
    problem?.state === 'draft' ? problem.savedAt : null,
  );
  /** 한 번도 저장하지 않은 새 문제면 null이다. */
  const [problemId, setProblemId] = useState(problem?.id ?? null);
  const [isSending, setIsSending] = useState(false);
  const [checks, setChecks] = useState(problem?.checks ?? NEW_CHECKS);
  /** 운영자의 승인을 기다리는 중이면 공개를 신청한 날 */
  const [requestedAt, setRequestedAt] = useState(
    problem?.state === 'waiting' ? problem.requestedAt : null,
  );
  /** 확인하려고 했을 때부터 빈 항목을 붉게 표시한다. */
  const [showsMissing, setShowsMissing] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const isReadOnly = requestedAt !== null || problem?.state === 'approved';
  const isDirty = !isSameContent(content, savedContent);
  const missingFields = findMissingFields(content);
  const missingIds = new Set(
    showsMissing ? missingFields.map(({ fieldId }) => fieldId) : [],
  );
  const asks = collectAsks(problem);
  const failedCheck = checks.find(({ failure }) => failure !== null);
  const unexecutedCount = checks.filter(
    ({ status }) => status === 'unexecuted',
  ).length;
  const progress = getProgress({
    problem,
    requestedAt,
    missingFields,
    checks,
    conditions: content.conditions,
    isUnchanged: isSameContent(content, initialContent),
  });

  // 목록의 “조건 3 고치기”처럼 고칠 곳을 주소에 담아 열면 그 입력으로 옮긴다.
  useEffect(() => {
    focusField(window.location.hash.slice(1));
  }, []);

  function changeContent(change: Partial<ProblemContent>): void {
    setContent({ ...content, ...change });
    if (CLIENT_FIELDS.some((field) => field in change)) {
      setChecks(markStale(checks, 'client'));
    }
    if (GRADER_FIELDS.some((field) => field in change)) {
      setChecks(markStale(checks, 'grader'));
    }
  }

  async function registerFiles(
    files: readonly File[],
    folder: string,
    kind?: HiddenFileKind,
  ) {
    if (isReadOnly || isSending || !files.length) return;
    const scope = kind ? 'hidden' : 'starter';
    const paths = new Set(files.map((file) => folder + file.name));
    const existing = kind ? content.hiddenFiles : content.starterFiles;
    const limit = kind ? MAX_HIDDEN_FILES : MAX_STARTER_FILES;
    if (
      paths.size + existing.filter((file) => !paths.has(file.path)).length >
      limit
    )
      return notifyTooManyFiles(limit);
    const total =
      [...content.hiddenFiles, ...content.starterFiles]
        .filter((file) => !paths.has(file.path))
        .reduce((n, f) => n + (f.size ?? 0), 0) +
      files.reduce((n, f) => n + f.size, 0);
    if (total > ATTACHMENT_LIMIT || paths.size !== files.length) {
      setToast({
        text:
          total > ATTACHMENT_LIMIT
            ? '시작 파일과 채점 파일은 합쳐서 100MB까지입니다.'
            : '같은 이름의 파일이 있습니다.',
        tone: 'info',
      });
      return;
    }
    setIsSending(true);
    try {
      const added = [];
      for (const file of files) {
        setUploading(file.name + ' 확인 중');
        added.push(
          await uploadFile(file, folder + file.name, scope, (percent) =>
            setUploading(
              file.name +
                (percent === 100 ? ' 검증 중' : ' · ' + percent + '%'),
            ),
          ),
        );
      }
      if (kind)
        changeContent({
          hiddenFiles: mergeFiles(
            content.hiddenFiles,
            added.map((item) => ({ ...item, kind })),
          ),
        });
      else
        changeContent({
          starterFiles: mergeFiles(content.starterFiles, added),
        });
      setToast({
        text: files.length + '개 파일을 확인했어요. 원고를 저장해 주세요.',
        tone: 'success',
      });
    } catch (error) {
      setToast({
        text:
          error instanceof Error
            ? error.message
            : '파일 등록에 실패했습니다. 다시 선택해 주세요.',
        tone: 'info',
      });
    } finally {
      setUploading('');
      setIsSending(false);
    }
  }

  function addHiddenFiles(
    kind: HiddenFileKind,
    folder: string,
    files: readonly File[],
  ): void {
    if (catalog) return void registerFiles(files, folder, kind);
    const added = files.map((file) => ({
      kind,
      path: `${folder}${file.name}`,
      description: formatFileNote(file),
    }));
    const hiddenFiles = mergeFiles(content.hiddenFiles, added);
    if (hiddenFiles.length > MAX_HIDDEN_FILES) {
      notifyTooManyFiles(MAX_HIDDEN_FILES);
      return;
    }
    changeContent({ hiddenFiles });
    notifyFilesAdded();
  }

  function addStarterFiles(files: readonly File[]): void {
    if (catalog) return void registerFiles(files, 'data/');
    const added = files.map((file) => ({
      path: `data/${file.name}`,
      description: formatFileNote(file),
    }));
    const starterFiles = mergeFiles(content.starterFiles, added);
    if (starterFiles.length > MAX_STARTER_FILES) {
      notifyTooManyFiles(MAX_STARTER_FILES);
      return;
    }
    changeContent({ starterFiles });
    notifyFilesAdded();
  }

  function notifyTooManyFiles(limit: number): void {
    setToast({ text: `파일은 ${limit}개까지 넣을 수 있어요.`, tone: 'info' });
  }

  // 목록 전환 전 로컬 데모에서는 파일 내용을 전송하지 않는다.
  function notifyFilesAdded(): void {
    setToast({
      text: '목록에 이름만 넣었어요. 파일은 아직 올리지 않았어요.',
      tone: 'info',
    });
  }

  /** 저장한 문제의 ID를 돌려준다. 저장하지 못했으면 이유를 알리고 null을 돌려준다. */
  async function saveContent(): Promise<string | null> {
    if (problemId !== null && !isDirty) {
      return problemId;
    }
    const response = await (problemId === null
      ? sendJson('POST', '/authored-problems', content)
      : sendJson('PUT', `/authored-problems/${problemId}`, content));
    if (!response?.ok) {
      setToast({ text: describeSaveFailure(response), tone: 'info' });
      return null;
    }
    let savedId = problemId;
    if (savedId === null) {
      savedId = createdSchema.parse(await response.json()).id;
      setProblemId(savedId);
      // 새로고침해도 저장한 문제가 열리게 한다. 적고 있던 화면은 그대로 둔다.
      window.history.replaceState(null, '', `/author/${savedId}`);
    }
    setSavedContent(content);
    setSavedAt(formatKoreanTime(new Date().toISOString()));
    return savedId;
  }

  /** 보내는 동안 다시 누르지 못하게 한다. */
  async function sendOnce(send: () => Promise<void>): Promise<void> {
    if (isSending) {
      return;
    }
    setIsSending(true);
    try {
      await send();
    } catch (error) {
      reportError(error);
      setToast({ text: describeSaveFailure(null), tone: 'info' });
    } finally {
      setIsSending(false);
    }
  }

  async function saveDraft(): Promise<void> {
    if ((await saveContent()) !== null) {
      setToast({
        text: '초안을 저장했어요. 운영자에게는 보내지 않았어요.',
        tone: 'success',
      });
    }
  }

  /** 고친 뒤에 확인하지 않은 항목만 다시 본다. */
  function runChecks(): void {
    if (missingFields.length > 0) {
      setShowsMissing(true);
      focusField(missingFields[0].fieldId);
      setToast({
        text: `빠진 항목 ${missingFields.length}개를 먼저 채워 주세요.`,
        tone: 'info',
      });
      return;
    }
    if (checks.every(({ status }) => status !== 'stale')) {
      setToast({
        text: '확인한 뒤에 고친 내용이 없어 결과가 그대로예요.',
        tone: 'info',
      });
      return;
    }
    const results = checkContent(content);
    const nextChecks = checks.map((check) =>
      check.status === 'stale'
        ? (results.find(({ id }) => id === check.id) ?? check)
        : check,
    );
    setChecks(nextChecks);
    setToast(
      nextChecks.some(({ status }) => status === 'failed')
        ? { text: '통과하지 못한 확인이 있어요.', tone: 'info' }
        : {
            text: '적은 내용을 확인했어요. 채점기와 AI 고객은 실행하지 않았어요.',
            tone: 'info',
          },
    );
  }

  async function requestPublish(): Promise<void> {
    if (
      catalog &&
      [...content.starterFiles, ...content.hiddenFiles].some(
        (file) => !file.uploadId,
      )
    ) {
      setIsConfirming(false);
      setToast({
        text: '이름만 저장된 파일이 있어요. 같은 이름으로 파일을 다시 선택해 주세요.',
        tone: 'info',
      });
      return;
    }
    const savedId = await saveContent();
    setIsConfirming(false);
    if (savedId === null) {
      return;
    }
    const response = await sendJson(
      'POST',
      `/authored-problems/${savedId}/request`,
      content,
    );
    if (!response?.ok) {
      setToast({ text: describeSaveFailure(response), tone: 'info' });
      return;
    }
    setRequestedAt(formatKoreanDay(new Date().toISOString()));
    setToast({ text: '공개를 신청했어요.', tone: 'success' });
    window.scrollTo({ top: 0 });
  }

  return (
    <>
      <div className="container">
        <div className="relative flex flex-wrap items-end justify-between gap-x-2 gap-y-3">
          <div>
            <BackLink href="/author">내 문제 목록</BackLink>
            <h1 className="sphinx-title mt-3">
              {isReadOnly
                ? '문제 확인'
                : problem
                  ? '문제 수정'
                  : '새 문제 만들기'}
            </h1>
          </div>
          {!isReadOnly && (
            <div className="flex items-center gap-4">
              <span
                aria-live="polite"
                className="text-cell text-muted max-md:absolute max-md:top-0 max-md:right-0 max-md:text-caption"
              >
                {isDirty
                  ? '저장하지 않은 변경 사항'
                  : savedAt && `${savedAt}에 저장함`}
              </span>
              <Button
                variant="primary"
                disabled={isSending}
                onClick={() => void sendOnce(saveDraft)}
              >
                임시 저장
              </Button>
            </div>
          )}
        </div>
        {catalog && problem?.state === 'approved' && (
          <PublicationPanel id={problem.id} />
        )}
        <EditorSummary
          progress={progress}
          missingFields={isReadOnly ? [] : missingFields}
          action={getSummaryAction(progress, runChecks)}
        />
        {problem?.state === 'returned' && !isReadOnly && (
          <section aria-labelledby="notes-title" className="mt-8">
            <h2 id="notes-title" className="title-part">
              운영자가 고쳐 달라고 한 곳
            </h2>
            <p className="text-cell mt-[3px] mb-3.5 leading-[1.65]">
              {problem.returnedAt}에 돌려보낼 때의 원고입니다.
            </p>
            <ReviewNotes notes={problem.notes} />
          </section>
        )}
      </div>

      {catalog && !isReadOnly && (
        <p role="status" className="container text-cell mt-4 wrap-anywhere">
          {uploading ||
            '소스 코드, CSV, JSON, PDF, 이미지, ZIP 파일을 합쳐 100MB까지 올릴 수 있어요. 실행 파일은 ZIP 안에도 넣을 수 없어요.'}
        </p>
      )}
      <div
        inert={isSending}
        className="container mt-6 grid items-start gap-6 min-[980px]:grid-cols-2"
      >
        <EditorPane
          side="shown"
          icon={IconEye}
          title="응시자에게 보이는 내용"
          description="문제 설명과 시작 파일은 응시자가 바로 볼 수 있어요."
        >
          <ShownFields
            content={content}
            onChange={changeContent}
            missingIds={missingIds}
            asks={asks}
            isReadOnly={isReadOnly}
          />
          <div className="mt-6 border-t border-line pt-6">
            <ProblemFiles
              title="시작 파일"
              description="응시자의 작업 공간에 그대로 들어갑니다."
              files={content.starterFiles}
              ask={asks.get(FIELD_IDS.addStarterFile)}
              onRemove={(file) =>
                changeContent({
                  starterFiles: content.starterFiles.filter(
                    (candidate) => candidate !== file,
                  ),
                })
              }
              adders={[
                {
                  id: FIELD_IDS.addStarterFile,
                  label: '파일 추가',
                  onAdd: addStarterFiles,
                },
              ]}
              isReadOnly={isReadOnly}
            />
          </div>
        </EditorPane>
        <EditorPane
          side="hidden"
          icon={IconEyeOff}
          title="응시자에게 숨기는 내용"
          description="문제 화면에는 숨긴 조건과 채점 자료가 표시되지 않아요."
        >
          <ConditionFields
            conditions={content.conditions}
            onChange={(conditions) => changeContent({ conditions })}
            missingIds={missingIds}
            asks={asks}
            failure={failedCheck?.failure}
            isFailureStale={failedCheck?.status === 'stale'}
            onRetry={runChecks}
            isReadOnly={isReadOnly}
          />
          <div className="mt-6 border-t border-line pt-6">
            <ProblemFiles
              title="숨긴 데이터와 예시"
              description="제출물을 채점하고 채점기를 확인할 때만 씁니다."
              files={content.hiddenFiles}
              ask={asks.get(getAddFileId('data'))}
              onRemove={(file) =>
                changeContent({
                  hiddenFiles: content.hiddenFiles.filter(
                    (candidate) => candidate !== file,
                  ),
                })
              }
              adders={HIDDEN_FILE_KINDS.map(({ kind, label, folder }) => ({
                id: getAddFileId(kind),
                label: `${label} 추가`,
                onAdd: (files: readonly File[]) =>
                  addHiddenFiles(kind, folder, files),
                missingText:
                  missingIds.has(getAddFileId(kind)) && '파일을 넣어 주세요.',
              }))}
              isReadOnly={isReadOnly}
            />
          </div>
        </EditorPane>
      </div>

      <div className="container mt-12" inert={isSending}>
        <VerifyChecks
          checks={checks}
          blockedReason={progress.blockedReason}
          onRun={runChecks}
          onRequestPublish={() => setIsConfirming(true)}
          isReadOnly={isReadOnly}
        />
      </div>

      <Dialog
        title="공개를 신청할까요?"
        isOpen={isConfirming}
        onClose={() => setIsConfirming(false)}
      >
        <p>
          지금 내용을 저장하고 운영자에게 승인을 요청합니다. 승인을 기다리는
          동안에는 고칠 수 없습니다.
        </p>
        {unexecutedCount > 0 && (
          <p className="mt-2">
            확인 {checks.length}개 중 {unexecutedCount}개는 채점기와 AI 고객을
            실행하지 않고 적은 내용만 봤습니다.
          </p>
        )}
        <ActionRow>
          <Button onClick={() => setIsConfirming(false)}>취소</Button>
          <Button
            variant="primary"
            disabled={isSending}
            onClick={() => void sendOnce(requestPublish)}
          >
            공개 신청하기
          </Button>
        </ActionRow>
      </Dialog>
      <Toast message={toast} onHide={() => setToast(null)} />
    </>
  );
}

/** 운영자가 적은 것을 입력의 id로 찾는다. 돌려받은 문제가 아니면 비어 있다. */
function collectAsks(
  problem: AuthoredProblem | null,
): ReadonlyMap<string, string> {
  const asks = new Map<string, string>();
  if (problem?.state === 'returned') {
    for (const { place, ask } of problem.notes) {
      const fieldId = getPlaceFieldId(place);
      if (fieldId !== undefined) {
        asks.set(fieldId, ask);
      }
    }
  }
  return asks;
}

function describeSaveFailure(response: Response | null): string {
  switch (response?.status) {
    case 401:
      return '로그인이 풀렸어요. 다른 탭에서 로그인한 뒤 다시 저장해 주세요.';
    case 409:
      return '지금은 저장할 수 없는 문제예요. 새로고침해서 상태를 확인해 주세요.';
    default:
      return '저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.';
  }
}

function getSummaryAction(
  { failedCondition, canRun }: EditorProgress,
  onRun: () => void,
): ReactNode {
  if (failedCondition) {
    return (
      <Button
        variant="subtle"
        onClick={() => focusField(failedCondition.fieldId)}
      >
        조건 {failedCondition.number} 고치기
      </Button>
    );
  }
  return (
    canRun && (
      <Button variant="subtle" onClick={onRun}>
        확인하기
      </Button>
    )
  );
}

interface EditorPaneProps {
  readonly side: 'shown' | 'hidden';
  readonly icon: TablerIcon;
  readonly title: string;
  readonly description: string;
  readonly children: ReactNode;
}

/** 한쪽에 조건이나 파일을 추가해도 다른 쪽의 입력 위치는 유지한다. */
function EditorPane({
  side,
  icon,
  title,
  description,
  children,
}: EditorPaneProps) {
  const isShown = side === 'shown';
  return (
    <section
      aria-labelledby={`editor-${side}`}
      className="min-w-0 rounded-panel border border-line bg-surface shadow-(--panel-shadow)"
    >
      <div
        className={`flex items-center gap-3.5 rounded-t-panel border-b border-line px-6 py-5 max-md:gap-3 max-md:p-4 ${isShown ? 'bg-blue-selected' : 'bg-(--sand)'}`}
      >
        <span
          className={`grid size-10 shrink-0 place-items-center rounded-control text-on-fill max-md:size-9 ${isShown ? 'bg-blue' : 'bg-(--accent-ink)'}`}
        >
          <Icon icon={icon} size={22} />
        </span>
        <div>
          <h2 id={`editor-${side}`} className="title-dialog max-md:title-part">
            {title}
          </h2>
          <p className="text-cell mt-1 text-body">{description}</p>
        </div>
      </div>
      <div className="p-6 max-md:p-4">{children}</div>
    </section>
  );
}
