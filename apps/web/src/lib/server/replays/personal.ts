import { notFound } from 'next/navigation';
import { z } from 'zod';
import {
  attemptReplay,
  workspaceStatus,
  workspaceFile,
  workspaceProblem,
} from '@project-c/contracts';
import { requireLogin } from '@/lib/server/require-login';
import { requireTrial } from '@/lib/server/trial-access';
import { fetchApi } from '@/lib/server/api';
import { getProblem } from '@/lib/practice-catalog';
import { personalReplay } from '@/components/solver/replay/personal';
export async function loadPersonalReview(
  problemId: string,
  attempt: unknown,
  isTrial = false,
) {
  const id = z.uuid().safeParse(attempt);
  if (!id.success || !workspaceProblem.safeParse(problemId).success) notFound();
  const base = '/v1/attempts/' + (isTrial ? 'trial/' : '') + id.data;
  let status;
  if (isTrial) {
    status = await requireTrial(problemId, id.data);
    if (!status.trial?.reviewed) notFound();
  } else {
    const user = await requireLogin(
      '/problems/' + problemId + '/review?attempt=' + id.data,
    );
    if (!user) notFound();
    const response = await fetchApi(base);
    if (!response.ok) notFound();
    status = workspaceStatus.parse(await response.json());
  }
  if (status.problemId !== problemId || status.state !== 'SUBMITTED')
    notFound();
  const result = await fetchApi(base + '/analysis/replay');
  if (!result.ok) notFound();
  const replay = attemptReplay.parse(await result.json());
  if (replay.problemId !== problemId) notFound();
  const task = status.pinnedProblem ?? (await getProblem(problemId));
  if (!task) notFound();
  const file = await fetchApi(
    base + '/submission?path=' + encodeURIComponent(replay.file),
  ).catch(() => null);
  const text = file?.ok ? workspaceFile.parse(await file.json()).text : null;
  const sections =
    'practice' in task
      ? (task.practice?.sections ?? [])
      : (status.pinnedProblem?.sections ?? []);
  return {
    ...personalReplay(id.data, replay, text, isTrial),
    problem: {
      id: problemId,
      title: task.title,
      request: task.request,
      sections,
    },
  };
}
