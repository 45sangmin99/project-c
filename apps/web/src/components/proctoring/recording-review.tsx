'use client';

import type { ProctoringRecord } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { findRecord, type RecordSource } from './proctoring-api';
import { RecordingPlayer } from './recording-player';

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
  }, [type, key]);

  return state.status === 'ready' ? (
    <RecordingPlayer record={state.record} />
  ) : (
    <p role="status" className="text-chat mt-2">
      {MESSAGES[state.status]}
    </p>
  );
}
