'use client';

import {
  examSessionSchema,
  workReceiptSchema,
  type Attempt,
  type ExamSession,
  type SendWork,
} from '@project-c/contracts';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ProctoringGate } from '../../proctoring/proctoring-gate';
import { finishProctoring } from '../../proctoring/proctoring-session';
import { leaveFullscreen } from '../../proctoring/fullscreen';
import { Button, ButtonLink } from '../../ui/button';
import { BackLink } from '../../ui/layout';
import { TrialWorkspace } from './trial-workspace';

interface ServerExamProps {
  readonly requiredExam?: {
    readonly problemId: string;
    readonly prepareHref: string;
  };
  readonly token: string;
  readonly name: string;
  readonly minutes: number;
  readonly resume: boolean;
}

export function ServerExam(props: ServerExamProps) {
  const [finished, setFinished] = useState(false);
  if (finished) {
    return (
      <main className="container py-16">
        <h1 className="title-page">응시가 완료됐습니다.</h1>
        <p className="my-5">
          제출한 답안과 확인 질문에 대한 답변이 저장됐습니다.
        </p>
        <ButtonLink href="/">홈으로</ButtonLink>
      </main>
    );
  }
  const workspace = (
    <ExamContent
      {...props}
      onFinish={() => {
        setFinished(true);
        if (props.requiredExam) {
          finishProctoring().catch(reportError);
          leaveFullscreen().catch(reportError);
        }
      }}
    />
  );
  return props.requiredExam ? (
    <ProctoringGate requiredExam={props.requiredExam}>
      {workspace}
    </ProctoringGate>
  ) : (
    workspace
  );
}

function ExamContent({
  token,
  name,
  minutes,
  resume,
  requiredExam,
  onFinish,
}: ServerExamProps & { readonly onFinish: () => void }) {
  const [session, setSession] = useState<ExamSession | null>(null);

  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef<Attempt | null>(null);
  const sending = useRef(false);
  const offset = useRef(0);
  const base = '/api/invites/' + encodeURIComponent(token) + '/assessment';

  async function start() {
    setStarting(true);
    setError('');
    try {
      const response = await fetch(base + '/start', { method: 'POST' });
      if (!response.ok) {
        throw new Error();
      }
      const data = examSessionSchema.parse(await response.json());
      offset.current = data.attempt.traces.length;
      setSession(data);
    } catch {
      setError(
        '응시를 시작하지 못했습니다. 초대 화면에서 로그인 계정과 동의 여부를 확인해 주세요.',
      );
    } finally {
      setStarting(false);
    }
  }

  // 이전 요청이 끝나는 동안 만들어진 최신 초안에는 그 사이의 모든 기록이 들어 있다.
  async function flush() {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setSaving(true);
    setError('');
    try {
      while (pending.current) {
        const next: Attempt = pending.current;
        const input: SendWork = {
          offset: offset.current,
          traces: next.traces.slice(offset.current),
          finish: next.status === 'grading',
        };
        if (input.traces.length === 0 && !input.finish) {
          pending.current = null;
          break;
        }
        const body = JSON.stringify(input);
        const response = await fetch(base + '/events', {
          method: 'POST',
          body,
          headers: { 'Content-Type': 'application/json' },
          keepalive: new Blob([body]).size < 60000,
        });
        if (!response.ok) {
          setError(
            response.status === 409
              ? '제출 상태가 변경되었습니다. 새로고침해 주세요.'
              : '저장되지 않았습니다. 연결과 로그인 상태를 확인해 주세요.',
          );
          break;
        }
        const receipt = workReceiptSchema.parse(await response.json());
        if (receipt.reload) {
          window.location.reload();
          return;
        }
        offset.current = receipt.count;
        if (pending.current === next) {
          pending.current = null;
        }
        if (receipt.completed) {
          onFinish();
          return;
        }
      }
    } catch {
      setError('서버에 저장하지 못했습니다. 연결 후 다시 시도해 주세요.');
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  // 감독 시험에서는 장비 준비 화면의 시작 버튼으로 이미 시간이 흐른다.
  const begin = useEffectEvent(start);
  const requested = useRef(false);
  useEffect(() => {
    if (requiredExam && !requested.current) {
      requested.current = true;
      void begin();
    }
  }, [requiredExam]);
  if (requiredExam && !session && !error) {
    return (
      <main className="container py-10" role="status">
        감독을 시작했습니다. 문제를 불러오는 중입니다.
      </main>
    );
  }
  if (!session) {
    return (
      <main className="container py-10">
        <div className="mx-auto grid max-w-form gap-5">
          <BackLink href={'/invite/' + encodeURIComponent(token)}>
            초대 안내
          </BackLink>
          <h1 className="title-page">{name}</h1>
          <p>
            제한 시간은 {minutes}분이며, 작업 기록과 답안은 서버에 저장됩니다.
            제출 후에는 AI 없이 확인 질문에 답해 주세요.
          </p>
          {error && (
            <p role="alert" className="text-red">
              {error}
            </p>
          )}
          <Button
            variant="primary"
            onClick={() => void start()}
            disabled={starting}
          >
            {starting
              ? '준비 중'
              : requiredExam
                ? '다시 불러오기'
                : resume
                  ? '이어서 응시'
                  : '응시 시작'}
          </Button>
        </div>
      </main>
    );
  }
  return (
    <>
      <div className="container py-2 text-cell" role="status">
        {error ? (
          <span className="text-red">
            {error} <Button onClick={() => void flush()}>저장 재시도</Button>
          </span>
        ) : saving ? (
          '서버에 저장 중'
        ) : (
          '서버에 저장됨'
        )}
      </div>
      <TrialWorkspace
        key={session.attempt.id}
        online
        exam={session.exam}
        attempt={session.attempt}
        onSave={(next) => {
          pending.current = next;
          void flush();
        }}
      />
    </>
  );
}
