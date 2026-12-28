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
  studioSchema,
  type Problem,
} from './solver';
import { savePracticeRecord } from './practice-record';
import { PromptStudio } from './studio';
import { useAttemptState } from './use-attempt-state';
import { command, desktopAccess, readRemote, seed } from './desktop-client';
import type { TerminalSession } from './cli-terminal';

const draftSchema = z.object({
  studio: studioSchema,
  remaining: z.number().nonnegative(),
  deadline: z.number().nullable(),
  submitted: z.boolean(),
  remote: remoteSchema.optional(),
});
type Draft = z.infer<typeof draftSchema>;
const nullableDraft = draftSchema.nullable();

interface WorkspaceProps {
  readonly problem: Problem;
  readonly seconds: number;
  readonly language?: string;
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
  language,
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
  const href = `/problems/${problem.id}`;

  useEffect(() => {
    if (!isReady) return;
    const previous = draft?.submitted ? null : draft;
    const duration = previous?.remaining ?? seconds;
    const deadline = previous?.deadline ?? Date.now() + duration * 1000;
    if (!previous?.deadline) {
      change({
        ...previous,
        studio: previous?.studio ?? createStudio(problem, language),
        remaining: duration,
        deadline,
        submitted: false,
      });
    }
    function tick() {
      setRemaining(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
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

  function submit() {
    void run(async (current) => {
      const latest = await collect(current);
      const studio = archiveStudio(latest.studio);
      if (
        (problem.practice || owner) &&
        !(await savePracticeRecord(owner, problem.id, {
          studio,
          usedSeconds: Math.max(0, seconds - remaining),
          submittedAt: Date.now(),
          answers: null,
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
      router.replace(href + '/questions');
    });
  }

  useEffect(() => {
    if (remaining === 0 && !busy && !message) submit();
  }, [remaining, busy, message]);

  if (!isReady && hasError) return <Unavailable />;
  if (!draft || draft.submitted || !isReady) return null;
  const files = draft.studio.files.filter((file) => file.text.trim());
  return (
    <>
      <div inert={busy}>
        <PromptStudio
          problem={problem}
          studio={draft.studio}
          clock={formatClock(remaining)}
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
      <SubmitDialog
        isOpen={isReviewing}
        files={files.map((file) => ({ path: file.name, modified: '' }))}
        missing={isReviewing ? getMissingFiles(problem, files) : []}
        onClose={() => {
          if (!busy) setIsReviewing(false);
        }}
        onSubmit={submit}
      />
      {(busy || message) && (
        <div className="fixed inset-x-0 top-14 z-50 mx-auto flex w-fit max-w-[92vw] items-center gap-4 rounded-control bg-surface px-5 py-3 text-ink shadow-toast">
          <p role={busy ? 'status' : 'alert'}>
            {busy ? '작업 파일을 확인하고 있어요.' : message}
          </p>
          {!busy && (
            <Button size="small" onClick={() => setMessage('')}>
              확인
            </Button>
          )}
        </div>
      )}
    </>
  );
}
