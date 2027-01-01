import { useEffect, useState } from 'react';
import {
  writtenResult,
  type PracticeActivity,
  type WrittenGrade,
} from '@project-c/contracts';
import { fetchActivity } from '../../../components/assistant/api';
import { api, latestSchema } from '../../../components/solver/practice/api';
import { lastPractice } from '../../../components/solver/practice-activity';
import type { Goal, HomeRow, Surface } from './home-schema';

export type Practice = HomeRow & {
  attemptId?: string;
  grade?: WrittenGrade;
  activity?: number;
};
export function submitted(row: HomeRow) {
  return row.state === 'submitted' || row.state === 'completed';
}
export function ongoing(row: HomeRow) {
  return row.state === 'paused' || row.state === 'in-progress';
}
export function destination(row: Practice): string {
  const path = '/problems/' + row.id;
  if (ongoing(row))
    return path + '/solve' + (row.attemptId ? '?attempt=' + row.attemptId : '');
  return submitted(row) ? path + '/result' : path;
}
function matches(text: string | undefined, term: string) {
  const normalize = (s: string) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/\s/g, '')
      .replace('디자이너', '디자인');
  return normalize(text ?? '').includes(normalize(term));
}
export function personalPlan(
  rows: Practice[],
  jobs: HomeRow[],
  goal?: Goal,
  history?: PracticeActivity,
) {
  const recent = [...rows].sort(
    (a, b) => (b.activity ?? 0) - (a.activity ?? 0),
  );
  const current = recent.find(ongoing);
  const last = recent.find(submitted);
  const assessment = recent.find((row) => row.grade);
  const related = goal
    ? rows.find(
        (row) =>
          !submitted(row) &&
          !ongoing(row) &&
          (!goal.company || matches(row.client, goal.company)) &&
          (!goal.role || matches(row.role, goal.role)),
      )
    : undefined;
  const job = goal?.company
    ? jobs.find(
        (row) => matches(row.company, goal.company ?? '') && row.deadline,
      )
    : undefined;
  return {
    history,
    current: current ?? related ?? last,
    last,
    assessment,
    job,
    goal,
    rows,
    related,
  };
}
export type Plan = ReturnType<typeof personalPlan>;
async function lookup(row: Practice, signal: AbortSignal): Promise<Practice> {
  if (!row.workspace) return row;
  const { attempt } = await api(
    '/latest/' + row.id,
    latestSchema,
    undefined,
    undefined,
    signal,
  );
  if (
    !attempt ||
    attempt.problemId !== row.id ||
    ['ABANDONED', 'INVALIDATED', 'INCOMPLETE'].includes(attempt.state)
  )
    return row;
  if (attempt.state !== 'SUBMITTED')
    return {
      ...row,
      attemptId: attempt.attemptId,
      state: attempt.pausedAt ? 'paused' : 'in-progress',
    };
  const result = await api(
    '/' + attempt.attemptId + '/analysis/written',
    writtenResult,
    undefined,
    undefined,
    signal,
  ).catch(() => null);
  return {
    ...row,
    state: 'completed',
    grade: result?.state === 'complete' ? result.grade : undefined,
  };
}

export function usePractice(
  surface: Surface | undefined,
  owner: string,
  goal?: Goal,
): Plan {
  const [records, setRecords] = useState<{
    source: Surface;
    rows: Practice[];
    history?: PracticeActivity;
  }>();
  useEffect(() => {
    if (!surface) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(7500),
    ]);
    const rows = surface.problems.map((row) => ({
      ...row,
      activity: Math.max(
        lastPractice(owner, row.id),
        row.submitted ? Date.parse(row.submitted) : 0,
      ),
    }));
    setRecords({ source: surface, rows });
    void fetchActivity(signal)
      .then((history) => {
        if (!signal.aborted)
          setRecords((prior) =>
            prior?.source === surface ? { ...prior, history } : prior,
          );
      })
      .catch(() => {
        // 도우미 API를 사용할 수 없으면 홈에서 읽은 문제별 기록을 쓴다.
      });
    if (rows.some((r) => r.workspace))
      void Promise.all(
        rows.map((row) => lookup(row, signal).catch(() => row)),
      ).then((resolved) => {
        if (!controller.signal.aborted)
          setRecords((prior) =>
            prior?.source === surface ? { ...prior, rows: resolved } : prior,
          );
      });
    return () => controller.abort();
  }, [surface, owner]);
  const all =
    records && records.source === surface
      ? records.rows
      : (surface?.problems ?? []);
  return personalPlan(
    all,
    surface?.jobs ?? [],
    goal,
    records?.source === surface ? records?.history : undefined,
  );
}
