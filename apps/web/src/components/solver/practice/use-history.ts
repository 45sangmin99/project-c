'use client';
import { useEffect, useState } from 'react';
import { practiceHistory, type PracticeHistory } from '@project-c/contracts';
import { api } from './api';

export function useHistory(enabled: boolean) {
  const [rows, setRows] = useState<PracticeHistory>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    void api(
      '/history',
      practiceHistory,
      undefined,
      undefined,
      AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    )
      .then((result) => {
        if (!signal.aborted) {
          setRows(result);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [enabled]);
  return { rows: enabled ? rows : undefined, failed: enabled && failed };
}
export function attemptHref(row: PracticeHistory[number]) {
  return '/problems/' + row.problemId + '/solve?attempt=' + row.attemptId;
}
export function submittedDay(row: PracticeHistory[number]) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(
    new Date(row.submittedAt),
  );
}
