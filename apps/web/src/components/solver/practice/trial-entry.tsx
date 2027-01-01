'use client';

import {
  trialInfo,
  workspaceStatus,
  type TrialInfo,
  type WorkspaceStatus,
} from '@project-c/contracts';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GuideInfo } from '../../problems/practice-exams';
import { Button, ButtonLink } from '../../ui/button';
import {
  api,
  attemptPath,
  describe,
  formatTime,
  TrialAccessDenied,
} from './api';
import {
  canStartTrial,
  startTrial,
  trialHref,
  trialLabel,
} from './event-trial';
import { TrialRecord } from './trial-record';

interface TrialEntryProps {
  readonly problemId: string;
  readonly versionId?: string;
  readonly workspace?: boolean;
  readonly guide?: GuideInfo;
}

export function TrialEntry({
  problemId,
  versionId,
  guide,
  workspace,
}: TrialEntryProps) {
  const [info, setInfo] = useState<TrialInfo>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let pending: AbortController | undefined;
    let timer: number | undefined;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      void api(
        '/trial/info/' + problemId,
        trialInfo,
        undefined,
        undefined,
        AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      )
        .then((next) => {
          if (controller.signal.aborted) return;
          setInfo(next);
          setError('');
          if (next.attempts.length || next.activeProblemId) {
            timer = window.setTimeout(refresh, 15000);
          }
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setInfo(undefined);
          setOpen(false);
          setError(
            !workspace || err instanceof TrialAccessDenied
              ? ''
              : '체험 기록을 확인하지 못했어요.',
          );
        });
    }
    refresh();
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel('sphinx-trial');
    channel?.addEventListener('message', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      pending?.abort();
      window.clearTimeout(timer);
      channel?.close();
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [problemId, retry, workspace]);
  return (
    <>
      <ButtonLink
        href={`/login?next=${encodeURIComponent('/problems/' + problemId)}`}
        variant="primary"
        size="large"
      >
        로그인하고 응시하기
      </ButtonLink>
      {error && (
        <div role="alert" className="text-cell">
          {error}{' '}
          <Button size="small" onClick={() => setRetry((n) => n + 1)}>
            다시 시도
          </Button>
        </div>
      )}
      {info && canStartTrial(info, versionId) && (
        <>
          <Button size="large" onClick={() => setOpen(true)}>
            비회원으로 체험하기
          </Button>
          {open && (
            <TrialConsent
              problemId={problemId}
              guide={guide}
              info={info}
              onClose={() => setOpen(false)}
            />
          )}
        </>
      )}
      {info?.activeProblemId && info.activeProblemId !== problemId && (
        <ButtonLink href={'/problems/' + info.activeProblemId}>
          진행 중인 체험으로 돌아가기
        </ButtonLink>
      )}
      {info?.attempts.map((attempt) => (
        <div
          key={attempt.attemptId}
          className="grid gap-3 border-t border-line pt-4"
        >
          <TrialRecord attempt={attempt} />
          {attempt.state === 'AWAY' ? (
            <ResumeTrial attempt={attempt} />
          ) : (
            <ButtonLink
              href={trialHref(problemId, attempt.attemptId)}
              prefetch={false}
            >
              {trialLabel(attempt)}
            </ButtonLink>
          )}
        </div>
      ))}
    </>
  );
}

function ResumeTrial({ attempt }: { readonly attempt: WorkspaceStatus }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function resume() {
    setBusy(true);
    setError('');
    try {
      await api(
        attemptPath(attempt.attemptId, true) + '/resume',
        workspaceStatus,
        {},
      );
      location.assign(trialHref(attempt.problemId, attempt.attemptId));
    } catch (err) {
      setError(describe(err));
      setBusy(false);
    }
  }
  return (
    <>
      <Button disabled={busy} onClick={() => void resume()}>
        {busy ? '복원 중…' : trialLabel(attempt)}
      </Button>
      {error && (
        <p role="alert" className="text-cell">
          {error}
        </p>
      )}
    </>
  );
}

interface TrialConsentProps extends TrialEntryProps {
  readonly info: TrialInfo;
  readonly onClose: () => void;
}

function TrialConsent({ problemId, guide, info, onClose }: TrialConsentProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const keyRef = useRef<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  async function start() {
    if (busy || !agreed || !info.problemVersionId) return;
    setBusy(true);
    setError('');
    try {
      keyRef.current ??= crypto.randomUUID();
      const attempt = await startTrial(
        problemId,
        info.problemVersionId,
        keyRef.current,
      );
      location.assign(trialHref(attempt.problemId, attempt.attemptId));
    } catch (err) {
      setError(describe(err));
      setBusy(false);
    }
  }
  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby="trial-title"
      className="m-auto max-h-[90dvh] w-[min(600px,calc(100vw-32px))] overflow-auto rounded-panel bg-surface p-6 text-body backdrop:bg-[rgb(0_0_0/0.42)]"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form
        className="grid gap-4 text-reading"
        onSubmit={(event) => {
          event.preventDefault();
          void start();
        }}
      >
        <h2 id="trial-title" className="title-dialog">
          비회원 체험 안내
        </h2>
        <div className="grid gap-2">
          {info.durationSeconds !== null && (
            <strong>
              제한 시간{' '}
              {info.durationSeconds % 60 === 0
                ? `${info.durationSeconds / 60}분`
                : formatTime(info.durationSeconds * 1000)}
            </strong>
          )}
          <p>
            화면을 닫아도 시간은 계속 흐릅니다. 마감 시 작업 파일을 자동
            제출합니다.
          </p>
          {guide && <p>외부 저장소 대신 작업 공간의 파일을 제출합니다.</p>}
        </div>
        {guide && (
          <details>
            <summary className="cursor-pointer font-semibold">
              {guide.title} · 진행 방식과 평가 기준
            </summary>
            <div className="mt-2 grid gap-2">
              <p>{guide.overview}</p>
              {[...guide.instructions, ...guide.criteria].map(
                ([title, text]) => (
                  <p key={title}>
                    <b>{title}</b> · {text}
                  </p>
                ),
              )}
            </div>
          </details>
        )}
        <details>
          <summary className="cursor-pointer font-semibold">
            자동 저장 및 이어 풀기
          </summary>
          <div className="mt-2 grid gap-2">
            <p>
              10분간 활동이 없으면 알림을 표시합니다. 15분간 활동이 없거나
              연결이 10분간 끊기면 파일과 대화를 저장하고 작업 공간을 닫습니다.
            </p>
            <p>
              같은 브라우저에서만 이어 풀 수 있습니다. 쿠키를 삭제하면 다시 열
              수 없습니다.
            </p>
            <p>
              공용 기기에서는 다른 사람이 기록을 볼 수 있습니다. 개인 창을
              사용하고 닫기 전에 기록을 삭제하세요.
            </p>
          </div>
        </details>
        <section className="grid gap-2 rounded-panel bg-soft p-4">
          <p>
            풀이와 평가를 위해 파일·답안·대화와 활동 기록을 보관하고 필요한
            내용을 AI에 전송합니다. 개인정보나 비밀키는 입력하지 마세요.
          </p>
          <details>
            <summary className="cursor-pointer font-semibold">
              수집 항목 및 보관 기한
            </summary>
            <div className="mt-2 grid gap-2">
              <p>
                복기를 위해 제출 링크, 편집·Git·터미널 작업, AI·담당자 대화,
                도구 실행과 테스트 결과, 탭 이동 및 연결 기록도 보관합니다.
              </p>
              <p>
                질문과 대화, 필요한 파일과 명령 결과, 답안과 풀이 기록을 AI에
                전송합니다. 모델 학습에는 제공하지 않습니다.
              </p>
              <ul className="list-disc pl-5">
                <li>
                  이어 풀기: 저장 후 최대 {info.retentionHours}시간(풀이 마감
                  전까지)
                </li>
                <li>추가 답안 작성: 파일 제출 후 {info.retentionHours}시간</li>
                <li>결과 열람: 분석 완료 후 {info.retentionHours}시간</li>
              </ul>
              <p>
                기록은 회원 계정으로 이전되지 않습니다. 기한이 지나거나 삭제한
                기록은 복구할 수 없습니다.
              </p>
            </div>
          </details>
        </section>
        <label className="flex items-start gap-2">
          <input
            className="mt-1 size-4 shrink-0"
            type="checkbox"
            required
            checked={agreed}
            disabled={busy}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          기록 수집·보관과 AI 전송에 동의합니다. (필수)
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button disabled={busy} onClick={onClose}>
            취소
          </Button>
          <Button type="submit" variant="primary" disabled={!agreed || busy}>
            {busy ? '체험 준비 중…' : '체험 시작하기'}
          </Button>
        </div>
      </form>
    </dialog>,
    document.body,
  );
}
