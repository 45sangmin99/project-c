import { previewReplay } from '@/lib/server/replays/practice-series';
import { assignedCases } from '@/lib/server/replays/assigned';
import { resolveReplay } from '@/lib/server/replays/catalog';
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
import { renderReplay } from '@/components/solver/replay/render';
import { personalReplay } from '@/components/solver/replay/personal';

export async function GET(
  request: Request,
  { params }: RouteContext<'/problems/[problemId]/review'>,
) {
  const { problemId } = await params;
  const search = new URL(request.url).searchParams;
  const caseId = search.get('case');
  const isTrial = search.has('trial');
  if (isTrial && search.size !== 1) notFound();
  if (caseId !== null) {
    if (!workspaceProblem.safeParse(problemId).success || search.has('attempt'))
      notFound();
    const user = await requireLogin(
      '/problems/' + problemId + '/review?case=' + encodeURIComponent(caseId),
    );
    if (!user) notFound();
    const item = assignedCases(user.id).find(
      (row) => row.problemId === problemId && row.id === caseId,
    );
    if (!item) notFound();
    const task = await getProblem(problemId);
    if (!task) notFound();
    const round = search.get('round');
    const preview = round === null ? null : previewReplay(item.id, round);
    if (round !== null && !preview) notFound();
    const replay = preview ?? (await resolveReplay(item).catch(() => null));
    if (!replay)
      return new Response(
        '풀이를 불러오지 못했어요. 잠시 후 새로고침해 주세요.',
        {
          status: 503,
          headers: {
            'Cache-Control': 'private, no-store',
            'Content-Type': 'text/plain; charset=utf-8',
          },
        },
      );
    return renderReplay({
      ...replay,

      exit:
        '/problems/' +
        problemId +
        '/result?case=' +
        item.id +
        (round ? '&round=' + round + '#rounds' : ''),
      problem: {
        title: task.title,
        request: task.request,
        sections: task.practice?.sections ?? [],
      },
    });
  }
  const id = z.uuid().safeParse(search.get(isTrial ? 'trial' : 'attempt'));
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
  return renderReplay({
    ...personalReplay(id.data, replay, text, isTrial),
    problem: {
      id: problemId,
      title: task.title,
      request: task.request,
      sections,
    },
  });
}
