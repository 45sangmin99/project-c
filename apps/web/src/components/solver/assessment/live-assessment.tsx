'use client';

import { useEffect, useRef, useState } from 'react';
import {
  workspaceAssessment,
  workspaceStatus,
  type AssessmentSheet,
  type WorkspaceAssessment,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { findCoverReason } from '../../proctoring/cover-reason';
import { useProctoring } from '../../proctoring/proctoring-session';
import { Button } from '../../ui/button';
import { api, describe } from '../practice/api';
import type { PracticeLink } from '../practice/use-practice-link';
import {
  assessmentLabels,
  responseFiles,
  type AnswerFile,
} from './assessment-sheet';
import { AssessmentSolver } from './assessment-solver';
import { answerStorage } from './answer-storage';

interface LiveProps {
  attempt: WorkspaceStatus;
  link: PracticeLink;
  prepared: boolean;
  blocked: boolean;
  clock: string;
  adopt: (next: WorkspaceStatus) => void;
  onLegacy: () => void;
  onSubmit: () => void;
  onExit: () => void;
}

export function LiveAssessment(props: LiveProps) {
  const { link, attempt, prepared, adopt, onLegacy, blocked, onExit } = props;
  const { attemptId, state, model } = attempt;
  const ready = state === 'READY';
  const { current, connected, send } = link;
  const proctoring = useProctoring();
  const covered = !!findCoverReason(proctoring);
  const [paper, setPaper] = useState<WorkspaceAssessment>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [confirmed, setConfirmed] = useState(prepared);
  const choosing = useRef(false);
  const starting = useRef(false);
  const type = paper?.assessmentType;

  // 응시 버전에 묶인 유형만 먼저 조회한다. 시작 API가 승인된 뒤에만 지문을 받는다.
  useEffect(() => {
    const abort = new AbortController();
    setError('');
    void api(
      '/' + attemptId + '/assessment',
      workspaceAssessment,
      undefined,
      undefined,
      abort.signal,
    )
      .then((result) => {
        if (abort.signal.aborted) return;
        if (!result.assessmentType) onLegacy();
        else if (!ready && result.sheet?.assessment !== result.assessmentType)
          setError('이 응시의 문제 자료를 확인할 수 없어요.');
        else setPaper(result);
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(describe(e));
      });
    return () => abort.abort();
  }, [attemptId, ready, retry, onLegacy]);

  // 감독 준비 화면에서 이미 시작을 눌렀다면 추가 도구 선택 없이 기존 실행기의 RAON을 연결한다.
  useEffect(() => {
    if (
      !ready ||
      !type ||
      !confirmed ||
      blocked ||
      error ||
      !connected ||
      covered
    )
      return;
    if (prepared && !proctoring.isLoaded) return;
    if (!current.provider) {
      if (current.providers && !current.providers.includes('raon')) {
        setError('이 환경에서 RAON을 사용할 수 없어요.');
        return;
      }
      if (!choosing.current) {
        choosing.current = send({
          type: 'login.choose',
          data: { provider: 'raon' },
        });
        if (!choosing.current) setError('AI 연결을 다시 확인해 주세요.');
      }
      return;
    }
    if (starting.current || !current.loginReady || current.provider !== 'raon')
      return;
    const selected = model ?? current.models[0];
    if (!selected || !current.models.includes(selected)) {
      setError('RAON 모델을 확인할 수 없어요.');
      return;
    }
    starting.current = true;
    void api('/' + attemptId + '/start', workspaceStatus, {
      provider: 'raon',
      model: selected,
    })
      .then(adopt)
      .catch((e) => setError(describe(e)));
  }, [
    ready,
    type,
    connected,
    current,
    confirmed,
    covered,
    prepared,
    proctoring.isLoaded,
    blocked,
    error,
    send,
    attemptId,
    model,
    adopt,
  ]);

  const [delayed, setDelayed] = useState(false);
  const waiting = !paper || (ready && confirmed) || (!ready && !paper?.sheet);
  useEffect(() => {
    if (!waiting || blocked || covered) return;
    const handle = setTimeout(() => setDelayed(true), 15000);
    return () => clearTimeout(handle);
  }, [waiting, ready, blocked, covered, retry]);
  if (!ready && paper?.sheet)
    return <LiveAnswers {...props} sheet={paper.sheet} />;
  return (
    <main className="personal-page grid h-full place-items-center bg-soft px-6 text-body">
      <section className="grid justify-items-center gap-4 text-center">
        <h1 className="title-dialog">
          {type ? assessmentLabels[type] : '문제 유형 확인 중'}
        </h1>
        <p role="status">
          {error ||
            (ready && !confirmed
              ? '시작하면 풀이 시간이 차감돼요.'
              : '응시 자료를 준비하고 있어요.')}
        </p>
        <div className="flex gap-3">
          <Button onClick={onExit}>나가기</Button>
          {error || delayed ? (
            <Button
              variant="primary"
              onClick={() => {
                setError('');
                setPaper(undefined);
                setDelayed(false);
                choosing.current = false;
                starting.current = false;
                setRetry((n) => n + 1);
              }}
            >
              다시 시도
            </Button>
          ) : (
            ready &&
            !confirmed &&
            type && (
              <Button
                variant="primary"
                disabled={blocked}
                onClick={() => setConfirmed(true)}
              >
                문제 시작
              </Button>
            )
          )}
        </div>
      </section>
    </main>
  );
}

function LiveAnswers({
  sheet,
  link,
  attempt,
  clock,
  blocked,
  onSubmit,
  onExit,
}: LiveProps & { sheet: AssessmentSheet }) {
  const [storage] = useState(() => answerStorage(link.send));
  const [initial, setInitial] = useState<AnswerFile[]>();
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const draft = useRef<AnswerFile[] | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reading = useRef(false);
  const { connected, opened, saved, files, current } = link;

  useEffect(() => storage.receive(opened), [storage, opened]);
  useEffect(() => storage.receive(saved), [storage, saved]);
  useEffect(() => {
    if (!connected) storage.disconnect();
    return () => {
      clearTimeout(timer.current);
      storage.disconnect();
    };
  }, [storage, connected]);

  // 파일 목록보다 먼저 빈 답안을 만들면 기존 응시를 덮어쓸 수 있다.
  useEffect(() => {
    if (
      initial ||
      reading.current ||
      restoreFailed ||
      !connected ||
      current.state !== 'RUNNING' ||
      !files.length
    )
      return;
    const paths = responseFiles(sheet, [])
      .map((f) => f.path)
      .filter((path) => files.some((f) => f.path === path));
    reading.current = true;
    void storage
      .restore(paths)
      .then(setInitial)
      .catch(() => setRestoreFailed(true))
      .finally(() => {
        reading.current = false;
      });
  }, [storage, initial, restoreFailed, connected, current.state, files, sheet]);
  useEffect(() => {
    if (initial || !connected || blocked) return;
    const timer = setTimeout(() => setRestoreFailed(true), 15000);
    return () => clearTimeout(timer);
  }, [initial, connected, blocked, restoreFailed]);

  async function save(answers = draft.current, force = false) {
    clearTimeout(timer.current);
    if (!answers) return true;
    setSaving(true);
    try {
      await storage.save(answers, force);
      if (answers === draft.current) {
        setFailed(false);
        draft.current = null;
      }
      return true;
    } catch {
      setFailed(true);
      return false;
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    if (connected && !blocked && draft.current) void save();
  }, [connected, blocked]);

  if (!initial)
    return (
      <main className="personal-page grid h-full place-items-center bg-soft px-6 text-center text-body">
        <section className="grid gap-4">
          <p role="status">
            {restoreFailed
              ? '기존 답안을 확인하지 못했어요. 저장된 파일은 그대로 유지돼요.'
              : '저장된 답안을 확인하고 있어요.'}
          </p>
          {restoreFailed && (
            <Button
              onClick={() => {
                setRestoreFailed(false);
                link.send({ type: 'file.list' });
              }}
            >
              다시 시도
            </Button>
          )}
          <Button onClick={onExit}>나가기</Button>
        </section>
      </main>
    );
  return (
    <AssessmentSolver
      problem={sheet}
      attemptId={attempt.attemptId}
      clock={clock}
      link={link}
      initialFiles={initial}
      blocked={blocked || leaving}
      notice={
        failed && (
          <>
            답안 저장에 실패했어요.{' '}
            <button className="underline" onClick={() => void save()}>
              다시 저장
            </button>
          </>
        )
      }
      onDraftChange={(answers) => {
        draft.current = answers;
        clearTimeout(timer.current);
        timer.current = setTimeout(
          () => void save(),
          sheet.assessment === 'knowledge' ? 0 : 350,
        );
      }}
      onExit={() => {
        if (leaving) return;
        setLeaving(true);
        void save()
          .then((ok) => {
            if (ok) onExit();
          })
          .finally(() => setLeaving(false));
      }}
      onSubmit={async (answers) => {
        // 마지막 입력과 에이전트의 파일 변경까지 고려해, 모든 저장 응답을 확인한 뒤 제출을 연다.
        draft.current = answers;
        if (await save(answers, true)) onSubmit();
      }}
      saving={saving}
    />
  );
}
