import { z } from 'zod';
import { writtenQuestion } from '@project-c/contracts';
import { planCoaching } from '@project-c/contracts/raon';
import { getIdentityConfig, canPost } from '@/lib/server/identity-config';
import { currentUser } from '@/lib/server/identity';
import { serveLocalRaon } from '@/lib/server/local-raon';
import { assignedCases } from '@/lib/server/replays/assigned';
import { exampleRounds } from '@/lib/server/replays/example-rounds';

const schema = z.strictObject({
  caseId: z.string().max(80),
  selected: z.int().positive(),
  input: writtenQuestion,
});
export async function POST(request: Request) {
  const config = getIdentityConfig();
  if (!config || !canPost(request.headers, config.origin))
    return new Response(null, { status: 403 });
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const cases = await assignedCases(user.id);
  if (!cases.length) return new Response(null, { status: 404 });
  return serveLocalRaon(request, {
    schema,
    enableBuild: false,
    authorizeRemote: async () => true,
    timeoutMs: 45000,
    run: async ({ caseId, selected, input }, key, signal) => {
      const item = cases.find((c) => c.id === caseId);
      if (!item) throw new Error();
      const rounds = exampleRounds(item).map(
        ({ round, scores, summary, next }) => ({
          round,
          scores,
          summary,
          next,
        }),
      );
      if (!rounds.some((r) => r.round === selected)) throw new Error();
      const priority = item.steps.find(
        (step) => step.mark === '??' && step.gain,
      );
      return planCoaching(
        key,
        {
          input,
          rounds,
          selected,
          scenes:
            selected === rounds.length && priority
              ? { 우선_보완할_점: priority.review, 추천_요청: priority.retry }
              : undefined,
        },
        signal,
      );
    },
  });
}
