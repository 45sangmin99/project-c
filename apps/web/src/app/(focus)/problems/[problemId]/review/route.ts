import { previewReplay } from '@/lib/server/replays/practice-series';
import { assignedCases } from '@/lib/server/replays/assigned';
import { resolveReplay } from '@/lib/server/replays/catalog';
import { notFound } from 'next/navigation';
import { workspaceProblem } from '@project-c/contracts';
import { loadPersonalReview } from '@/lib/server/replays/personal';
import { requireLogin } from '@/lib/server/require-login';
import { getProblem } from '@/lib/practice-catalog';
import { renderReplay } from '@/components/solver/replay/render';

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
  return renderReplay(
    await loadPersonalReview(
      problemId,
      search.get(isTrial ? 'trial' : 'attempt'),
      isTrial,
    ),
  );
}
