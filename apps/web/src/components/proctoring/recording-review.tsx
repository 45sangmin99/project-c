'use client';

import type { ProctoringRecord } from '@project-c/contracts';
import { useEffect, useRef, useState } from 'react';
import { DiscardedRecording } from './discarded-recording';
import { findRecord, type RecordSource } from './proctoring-api';
import { canRecordGrow, RECORD_REFRESH_MS } from './record-refresh';
import { RECORDING_ANCHOR } from './recording-anchor';
import { RecordingPlayer } from './recording-player';
import { CompleteReview } from './retention/complete-review';
import { announceDiscard, onDiscard } from './retention/discard-signal';
import { describeFiles } from './retention/retention-text';

type ReviewState =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  | { readonly status: 'ready'; readonly record: ProctoringRecord };

const MESSAGES = {
  loading: '감독 기록을 불러오고 있습니다.',
  missing: '녹화한 감독 기록이 없습니다.',
  failed: '감독 기록을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.',
} as const;

interface RecordingReviewProps {
  readonly source: RecordSource;
}

export function RecordingReview({ source }: RecordingReviewProps) {
  const [state, setState] = useState<ReviewState>({ status: 'loading' });
  const { type } = source;
  const key = source.type === 'invite' ? source.token : source.id;
  const [discardCount, setDiscardCount] = useState(0);

  useEffect(() => onDiscard(() => setDiscardCount((count) => count + 1)), []);

  useEffect(() => {
    let isCurrent = true;
    findRecord(type === 'invite' ? { type, token: key } : { type, id: key })
      .then((record): ReviewState =>
        record ? { status: 'ready', record } : { status: 'missing' },
      )
      .catch((error: unknown): ReviewState => {
        reportError(error);
        return { status: 'failed' };
      })
      .then((nextState) => {
        if (isCurrent) {
          setState(nextState);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [type, key, discardCount]);

  const record = state.status === 'ready' ? state.record : null;
  const isLoading = state.status === 'loading';
  useEffect(() => {
    // 화면을 연 때에는 로그인을 확인하느라 이 칸이 아직 없어 브라우저가 찾지 못한다.
    if (!isLoading && location.hash === `#${RECORDING_ANCHOR}`) {
      document.getElementById(RECORDING_ANCHOR)?.scrollIntoView();
    }
  }, [isLoading]);
  const filesStatus = record?.files.status;
  const lastStatusRef = useRef(filesStatus);
  useEffect(() => {
    // 처음 읽은 것은 다른 칸도 함께 읽었으므로 알리지 않는다.
    if (lastStatusRef.current && lastStatusRef.current !== filesStatus) {
      announceDiscard();
    }
    lastStatusRef.current = filesStatus;
  }, [filesStatus]);

  useEffect(() => {
    if (!record) {
      return;
    }
    if (!canRecordGrow(record, Date.now())) {
      return;
    }
    let isCurrent = true;
    let timer = setTimeout(refresh, RECORD_REFRESH_MS);
    function refresh(): void {
      findRecord(type === 'invite' ? { type, token: key } : { type, id: key })
        .catch(() => null)
        .then((next) => {
          if (!isCurrent) {
            return;
          }
          if (next) {
            setState({ status: 'ready', record: next });
          } else {
            // 다시 읽지 못하면 보던 기록을 그대로 두고 다음에 또 읽는다.
            timer = setTimeout(refresh, RECORD_REFRESH_MS);
          }
        })
        .catch(reportError);
    }
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [record, type, key]);

  async function refreshNow(): Promise<ProctoringRecord | null> {
    const next = await findRecord(source).catch((error: unknown) => {
      reportError(error);
      return null;
    });
    if (next) {
      setState({ status: 'ready', record: next });
    }
    return next;
  }

  if (state.status !== 'ready') {
    return (
      <p role="status" className="text-chat mt-2">
        {MESSAGES[state.status]}
      </p>
    );
  }
  const canJudge = type === 'invite';
  if (state.record.files.status !== 'kept') {
    return <DiscardedRecording record={state.record} canJudge={canJudge} />;
  }
  return (
    <>
      <p className={canJudge ? 'text-chat' : 'text-chat mt-4'}>
        {describeFiles(state.record.files, Date.now())}
      </p>
      <RecordingPlayer record={state.record} canJudge={canJudge} />
      {canJudge && (
        <CompleteReview record={state.record} onRefresh={refreshNow} />
      )}
    </>
  );
}
