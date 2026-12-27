'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { SubmitDialog } from '../attempt/submit-dialog';
import {
  getMissingFiles,
  archiveStudio,
  createStudio,
  studioSchema,
  type Problem,
} from './solver';
import { savePracticeRecord } from './practice-record';
import { SandboxWorkspace } from './sandbox-workspace';
import { sessionKey } from './sandbox';
import { PromptStudio } from './studio';
import { useLocalState } from './use-local-state';

const draftSchema = z
  .object({
    studio: studioSchema,
    remaining: z.number().nonnegative(),
    deadline: z.number().nullable(),
    submitted: z.boolean(),
  })
  .nullable();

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

export function Workspace(props: WorkspaceProps) {
  const [remote, setRemote] = useState<boolean | null>(null);
  useEffect(() => setRemote(Boolean(sessionKey())), []);
  if (remote === null) return null;
  if (remote)
    return (
      <SandboxWorkspace problem={props.problem} language={props.language} />
    );
  return <DemoWorkspace {...props} />;
}

function DemoWorkspace({ problem, seconds, isExam, language }: WorkspaceProps) {
  const router = useRouter();
  const {
    value: draft,
    setValue: save,
    isReady,
    hasError,
  } = useLocalState(
    `project-c:solver:${isExam ? 'exam' : 'practice'}:${problem.id}`,
    draftSchema,
    null,
  );
  const [submitError, setSubmitError] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [remaining, setRemaining] = useState(seconds);
  const href = `/problems/${problem.id}`;

  // 새로고침 시에는 종료 시각을 유지하고, 저장 후 나갔을 때만 남은 시간부터 다시 센다.
  useEffect(() => {
    if (!isReady) return;
    const previous = draft?.submitted ? null : draft;
    const duration = previous?.remaining ?? seconds;
    const deadline = previous?.deadline ?? Date.now() + duration * 1000;
    if (!previous?.deadline) {
      save({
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
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [isReady]);

  function submit() {
    if (!draft || draft.submitted) return;
    const studio = archiveStudio(draft.studio);
    if (
      problem.practice &&
      !savePracticeRecord(problem.id, {
        studio,
        usedSeconds: Math.max(0, seconds - remaining),
        submittedAt: Date.now(),
        answers: null,
      })
    ) {
      setIsReviewing(true);
      setSubmitError(true);
      return;
    }
    save({ ...draft, studio, submitted: true });
    router.replace(`${href}/questions`);
  }
  useEffect(() => {
    if (remaining === 0) submit();
  }, [remaining]);

  if (!draft || draft.submitted || !isReady) return null;
  const files = draft.studio.files.filter((file) => file.text.trim());
  return (
    <>
      <PromptStudio
        problem={problem}
        studio={draft.studio}
        clock={formatClock(remaining)}
        hasError={hasError}
        onSave={(studio) => save({ ...draft, studio })}
        onSubmit={() => setIsReviewing(true)}
        onExit={
          isExam
            ? undefined
            : () => {
                save({ ...draft, deadline: null, remaining });
                router.replace(href);
              }
        }
      />
      <SubmitDialog
        isOpen={isReviewing}
        files={files.map((file) => ({ path: file.name, modified: '' }))}
        missing={isReviewing ? getMissingFiles(problem, files) : []}
        hasError={submitError}
        onClose={() => setIsReviewing(false)}
        onSubmit={submit}
      />
    </>
  );
}
