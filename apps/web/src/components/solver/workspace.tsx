'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import {
  remoteSchema,
  type DesktopAccess,
  type DesktopProvider,
} from '@/lib/desktop';
import { SubmitDialog } from '../attempt/submit-dialog';
import { setDeadline } from '../proctoring/deadline';
import { Button } from '../ui/button';
import {
  archiveStudio,
  createStudio,
  getMissingFiles,
  reviewSubmission,
  removeEmptyTemplates,
  studioSchema,
  type Problem,
} from './solver';
import {
  attachFiles,
  discardAttachments,
  type Attachment,
} from './submission-files';
import { getSubmissionFields, submissionError } from './submission-fields';
import { readPracticeRecord, savePracticeRecord } from './practice-record';
import { PromptStudio } from './studio';
import { useAttemptState } from './use-attempt-state';
import { command, desktopAccess, readRemote, seed } from './desktop-client';
import type { TerminalSession } from './cli-terminal';

const draftSchema = z.object({
  studio: studioSchema,
  version: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  remaining: z.number().nonnegative().nullable(),
  deadline: z.number().nullable(),
  submitted: z.boolean(),
  remote: remoteSchema.optional(),
});
type Draft = z.infer<typeof draftSchema>;
const nullableDraft = draftSchema.nullable();

interface WorkspaceProps {
  readonly problem: Problem;
  readonly seconds: number | null;

  readonly isExam: boolean;
}

function formatClock(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

function Unavailable() {
  return (
    <main className="container py-12">
      <p role="alert" className="mb-4">
        계정 또는 풀이 기록을 확인하지 못했습니다. 이전 파일은 그대로
        두었습니다.
      </p>
      <Button onClick={() => window.location.reload()}>다시 시도</Button>
    </main>
  );
}

export function Workspace(props: WorkspaceProps) {
  const [access, setAccess] = useState<DesktopAccess | null>();
  useEffect(() => {
    void desktopAccess()
      .then(setAccess)
      .catch(() => setAccess(null));
  }, []);
  if (access === null) return <Unavailable />;
  if (!access)
    return (
      <p role="status" className="p-6">
        작업 환경을 확인하고 있어요.
      </p>
    );
  return <AttemptWorkspace {...props} access={access} />;
}

function AttemptWorkspace({
  problem,
  seconds,
  isExam,

  access,
}: WorkspaceProps & { readonly access: DesktopAccess }) {
  const { owner, providers } = access;
  const router = useRouter();
  const {
    value: draft,
    change,
    save,
    isReady,
    hasError,
  } = useAttemptState(
    owner,
    `project-c:solver:${isExam ? 'exam' : 'practice'}:${problem.id}`,
    nullableDraft,
    null,
  );
  const [isReviewing, setIsReviewing] = useState(false);
  const [remaining, setRemaining] = useState(seconds);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [session, setSession] = useState<TerminalSession | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const [fileError, setFileError] = useState(false);
  const href = `/problems/${problem.id}`;
  const hasQuestions =
    !problem.practice || problem.practice.questions.length > 0;

  // 새로고침 시에는 종료 시각을 유지하고, 저장 후 나갔을 때만 남은 시간부터 다시 센다.
  useEffect(() => {
    if (!isReady) return;
    const previous = draft?.submitted ? null : draft;
    const needsUpdate = previous && previous.version !== 4;
    const studio = previous?.studio ?? createStudio(problem);
    // 제한 시간이 없으면 예전 초안에 남은 종료 시각으로 자동 제출하지 않는다.
    const duration = seconds === null ? null : (previous?.remaining ?? seconds);
    const deadline =
      duration === null
        ? null
        : (previous?.deadline ?? Date.now() + duration * 1000);
    if (!previous || needsUpdate || previous.deadline !== deadline) {
      change({
        ...previous,
        version: 4,
        studio: needsUpdate ? removeEmptyTemplates(problem.id, studio) : studio,
        remaining: duration,
        deadline,
        submitted: false,
      });
    }
    if (deadline === null) return;
    const endTime = deadline;
    function tick() {
      setRemaining(Math.max(0, Math.ceil((endTime - Date.now()) / 1000)));
    }
    tick();
    setDeadline(deadline);
    const timer = setInterval(tick, 1000);
    return () => {
      clearInterval(timer);
      setDeadline(null);
    };
  }, [isReady]);

  async function run(task: (current: Draft) => Promise<void>) {
    if (!draft || draft.submitted || lock.current) return;
    lock.current = true;
    setMessage('');
    setBusy(true);
    try {
      await task(draft);
    } catch (error) {
      setIsReviewing(false);
      setMessage(
        error instanceof Error && error.message.startsWith('동시에 수정')
          ? error.message
          : '파일을 불러오거나 저장하지 못했어요. 로그인과 연결을 확인한 뒤 다시 시도하세요.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function store(next: Draft) {
    if (!(await save(next))) throw new Error('Save failed');
  }

  function start(provider: DesktopProvider) {
    void run(async (current) => {
      if (!owner || session) return;
      const remote =
        current.remote ?? (await seed(owner, problem, current.studio));
      if (!current.remote) await store({ ...current, remote });
      setSession({ owner, mode: 'chat', problem: remote.id, provider });
    });
  }

  async function collect(current: Draft) {
    if (!current.remote) return current;
    if (!owner) throw new Error('Owner missing');
    setSession(null);
    const snapshot = await readRemote(
      owner,
      current.remote,
      current.studio,
      problem,
    );
    return { ...current, ...snapshot };
  }

  async function release(current: Draft) {
    if (!owner || !current.remote) return;
    await command({ action: 'finish', owner, problem: current.remote.id });
  }

  function sync() {
    void run(async (current) => {
      const withChanges = await collect(current);
      await store({ ...withChanges, remote: undefined });
      try {
        await release(current);
      } catch {
        setMessage(
          '편집기에 파일을 저장했어요. 원격 폴더 정리는 완료하지 못했습니다.',
        );
      }
    });
  }

  function review() {
    void run(async (current) => {
      if (current.remote) await store(await collect(current));
      setIsReviewing(true);
    });
  }

  async function addFiles(files: File[]) {
    if (!draft || !files.length) return;
    setIsAttaching(true);
    setFileError(false);
    try {
      const entries = await attachFiles(files);
      const attachments = [...(draft.studio.attachments ?? []), ...entries];
      change({ ...draft, studio: { ...draft.studio, attachments } });
    } catch {
      setFileError(true);
    } finally {
      setIsAttaching(false);
    }
  }

  async function removeFile(entry: Attachment) {
    if (!draft) return;
    setIsAttaching(true);
    setFileError(false);
    try {
      await discardAttachments([entry]);
      const attachments = draft.studio.attachments?.filter(
        (item) => item.key !== entry.key,
      );
      change({ ...draft, studio: { ...draft.studio, attachments } });
    } catch {
      setFileError(true);
    } finally {
      setIsAttaching(false);
    }
  }

  function submit() {
    void run(async (current) => {
      const latest = await collect(current);
      const previous = problem.practice?.acceptFiles
        ? (await readPracticeRecord(problem.id, { expectedOwner: owner }))
            .record?.studio.attachments
        : undefined;
      const studio = archiveStudio(latest.studio);
      if (
        (problem.practice || owner) &&
        !(await savePracticeRecord(owner, problem.id, {
          studio,
          implementation: problem.practice?.implementation
            ? reviewSubmission(problem, studio.files)
            : undefined,
          usedSeconds:
            seconds === null || remaining === null
              ? null
              : Math.max(0, seconds - remaining),
          submittedAt: Date.now(),
          answers: hasQuestions ? null : [],
        }))
      )
        throw new Error('Submission failed');
      await store({ ...latest, studio, submitted: true, remote: undefined });
      if (current.remote) {
        try {
          await release(current);
        } catch {
          window.alert(
            '제출은 저장했습니다. 원격 폴더 정리는 완료하지 못했습니다.',
          );
        }
      }
      if (previous?.length) {
        const obsolete = previous.filter(
          (file) => !studio.attachments?.some((item) => file.key === item.key),
        );
        // 이미 새 제출이 저장된 뒤의 정리 실패는 결과 화면으로 가는 것을 막지 않는다.
        void discardAttachments(obsolete).catch(() => undefined);
      }
      router.replace(hasQuestions ? href + '/questions' : href + '/result');
    });
  }

  useEffect(() => {
    if (remaining === 0 && !isAttaching && !busy && !message) submit();
  }, [remaining, busy, message, isAttaching]);

  if (!isReady && hasError) return <Unavailable />;
  if (!draft || draft.submitted || !isReady) return null;
  const files = draft.studio.files.filter((file) => file.text.trim());
  const fields = getSubmissionFields(problem.practice);
  const hasLink = fields.some((field) => {
    const value = draft.studio.responses?.[field.label]?.trim();
    return field.kind === 'url' && value && !submissionError(field, value);
  });

  return (
    <>
      <div inert={busy}>
        <PromptStudio
          problem={problem}
          studio={draft.studio}
          clock={remaining === null ? null : formatClock(remaining)}
          hasError={hasError}
          onSave={(studio) => {
            if (!lock.current) change({ ...draft, studio });
          }}
          onSubmit={review}
          remote={
            owner && providers.length
              ? {
                  providers,
                  session,
                  resume: !!draft.remote,
                  start,
                  stop: () => setSession(null),
                  sync,
                }
              : undefined
          }
          onExit={
            isExam
              ? undefined
              : () => {
                  void run(async (current) => {
                    setSession(null);
                    await store({ ...current, deadline: null, remaining });
                    router.replace(href);
                  });
                }
          }
        />
      </div>
      {message && (
        <p role="alert" className="fixed inset-x-0 top-0 z-50 bg-white p-3">
          {message}
        </p>
      )}
      {isReviewing && (
        <SubmitDialog
          hasQuestions={hasQuestions}
          files={files.map((file) => ({ path: file.name }))}
          fields={fields}
          responses={draft.studio.responses}
          onChange={(label, value) =>
            change({
              ...draft,
              studio: {
                ...draft.studio,
                responses: { ...draft.studio.responses, [label]: value },
              },
            })
          }
          upload={
            problem.practice?.acceptFiles
              ? {
                  items: draft.studio.attachments ?? [],
                  onAdd: addFiles,
                  onRemove: removeFile,
                  isBusy: busy || isAttaching,
                  hasError: fileError,
                }
              : undefined
          }
          missing={
            hasLink || draft.studio.attachments?.length
              ? []
              : getMissingFiles(problem, files)
          }
          hasError={hasError}
          onClose={() => {
            if (!busy && !isAttaching) setIsReviewing(false);
          }}
          onSubmit={submit}
        />
      )}
    </>
  );
}
