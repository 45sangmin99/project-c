import { jobStep } from '../hiring-plan';
import {
  runQuery,
  type Context,
} from '../../app/(company)/company/hiring/agent-tools';

// Apply rank windows to the scored population before a trailing role filter.
export function rankWindow(q: string, ctx: Context, select: boolean) {
  const text = q.replace(/\s/g, '');
  const interval = text.match(/(\d+)(?:위|등)(?:부터|~|-)(\d+)(?:위|등)/);
  const single = text.match(/(\d+)(?:등|위)(?:한명|1명|만|컷)/);
  const percent = text.match(/(상위|하위)(\d+(?:\.\d+)?)(?:%|퍼센트)/);
  const byRole =
    /(?:직무|직군|포지션)별/.test(text) && text.match(/(상위|하위)?(\d+)명씩/);
  const rank = text.match(/(상위|하위)(\d+)명/);
  const roles = [...new Set(ctx.people.map((p) => p.position).filter(Boolean))];
  const trailing =
    rank &&
    roles.find(
      (r) => r && text.indexOf(r.replaceAll(' ', '')) > text.indexOf(rank[0]),
    );
  if (!interval && !single && !percent && !byRole && !trailing) return;
  if (
    !text.includes('서류') ||
    text.includes('AI') ||
    text.includes('점이상') ||
    text.includes('점이하') ||
    (byRole && roles.some((r) => r && text.includes(r.replaceAll(' ', '')))) ||
    (!byRole &&
      !trailing &&
      roles.some((r) => r && text.includes(r.replaceAll(' ', ''))))
  )
    return;
  const step = jobStep.parse({
    stage: '서류',
    action: select ? 'select' : 'none',
    order: text.includes('하위') ? 'low' : 'high',
  });
  const ranked = runQuery(step, ctx, undefined, undefined, new Map());
  const offset = Number(interval?.[1] ?? single?.[1] ?? 1) - 1;
  const end = percent
    ? Math.ceil((ranked.ids.length * Number(percent[2])) / 100)
    : Number(
        interval?.[2] ??
          single?.[1] ??
          (byRole ? byRole[2] : undefined) ??
          rank?.[2],
      );
  if (offset < 0 || end <= offset || end > ranked.ids.length || end > 5000)
    return;
  const people = new Map(ctx.people.map((p) => [p.id, p]));
  const seen = new Map<string, number>();
  const ids = byRole
    ? ranked.ids.filter((id) => {
        const position = people.get(id)?.position;
        if (!position) return false;
        const n = (seen.get(position) ?? 0) + 1;
        seen.set(position, n);
        return n <= end;
      })
    : ranked.ids
        .slice(offset, end)
        .filter((id) => !trailing || people.get(id)?.position === trailing);
  if (!ids.length || ids.length > 5000) return;
  const result = runQuery(
    jobStep.parse({ action: step.action }),
    { ...ctx, people: ids.map((id) => people.get(id)!) },
    undefined,
    undefined,
    new Map(),
  );
  result.boardSelection = select;
  if (select) result.summary = ids.length + '명을 선택했어요.';
  if (single && text.includes('컷'))
    result.summary =
      '서류 ' +
      end +
      '등은 ' +
      people.get(ids[0])?.screeningScore +
      '점이에요.';
  return { result, revisions: ids.map((id) => people.get(id)!.revision) };
}
