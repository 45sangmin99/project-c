'use client';

import {
  FILE_RETENTION_DAYS,
  RECORD_RETENTION_DAYS,
} from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { findPhoneStatus } from './proctoring-api';
import { deleteLastPractice, useProctoring } from './proctoring-session';
import { RecordingReview } from './recording-review';

const PHONE_CHECK_MS = 1000;
/** 상태를 잠깐 묻지 못한 것은 다시 묻는다. */
const MAX_FAILURES = 5;

/** 감독을 켜고 연습했을 때만 보인다. 본인만 보고 지울 수 있다. */
export function PracticeRecording() {
  const { active, lastPracticeId, upload } = useProctoring();
  const [message, setMessage] = useState<string | null>(null);
  const isPhoneSending = usePhoneSending(lastPracticeId);
  const isFinishing =
    active?.mode === 'practice' || !upload.isComplete || isPhoneSending;

  async function remove(id: string): Promise<void> {
    try {
      await deleteLastPractice(id);
    } catch (error) {
      reportError(error);
      setMessage('지우지 못했습니다. 다시 눌러 주세요.');
    }
  }

  if (lastPracticeId === null && !isFinishing) {
    return null;
  }
  return (
    <section
      aria-labelledby="practice-recording"
      className="my-5 rounded-panel border border-line px-6 py-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="practice-recording" className="title-section">
            감독 기록
          </h2>
          <p className="text-chat mt-1">
            나만 볼 수 있습니다. 점수에는 넣지 않습니다. 시작하기 전에 찍은
            사진은 보여 주지 않습니다. 시작한 때부터 {FILE_RETENTION_DAYS}일이
            지나면 영상과 사진을, {RECORD_RETENTION_DAYS}일이 지나면 그 밖의
            기록을 지웁니다. 직접 지우면 모두 바로 지웁니다.
          </p>
        </div>
        {lastPracticeId !== null && !isFinishing && (
          <Button
            size="small"
            variant="danger"
            onClick={() => {
              remove(lastPracticeId).catch(reportError);
            }}
          >
            영상, 사진, 기록 모두 지우기
          </Button>
        )}
      </div>
      <p role="alert" className="text-chat mt-2 text-red empty:hidden">
        {message}
      </p>
      {lastPracticeId === null || isFinishing ? (
        <p role="status" className="text-chat mt-2">
          영상을 보내고 있습니다. 다 보내면 여기에서 볼 수 있습니다.
        </p>
      ) : (
        <RecordingReview source={{ type: 'session', id: lastPracticeId }} />
      )}
    </section>
  );
}

/** 휴대폰은 끝난 것을 몇 초 뒤에 알고 남은 영상을 보낸다. 그동안 기록을 보여 주면 빈 구간으로 보인다. */
function usePhoneSending(sessionId: string | null): boolean {
  const [isSending, setIsSending] = useState(true);

  useEffect(() => {
    if (sessionId === null) {
      return;
    }
    let isCurrent = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failureCount = 0;
    async function check(id: string): Promise<void> {
      const status = await findPhoneStatus(id).catch(() => null);
      if (!isCurrent) {
        return;
      }
      failureCount = status === null ? failureCount + 1 : 0;
      // 끊긴 휴대폰은 기다리지 않는다. 돌아와서 보낸 영상은 기록을 다시 읽을 때 나온다.
      if (
        status === 'active' ||
        (status === null && failureCount < MAX_FAILURES)
      ) {
        timer = setTimeout(() => {
          check(id).catch(reportError);
        }, PHONE_CHECK_MS);
      } else {
        setIsSending(false);
      }
    }
    setIsSending(true);
    check(sessionId).catch(reportError);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [sessionId]);

  return sessionId !== null && isSending;
}
