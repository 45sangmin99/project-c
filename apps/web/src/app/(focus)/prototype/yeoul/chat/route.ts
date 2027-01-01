import { serveLocalRaon } from '../../../../../lib/server/local-raon';
import { z } from 'zod';
import { MATERIALS } from '../task';
import { askRaon } from './raon';

const turnSchema = z.strictObject({
  question: z.string().trim().min(1).max(2000),
  files: z
    .array(z.enum([...MATERIALS, 'draft']))
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
  draft: z.string().max(4000).optional(),
  answer: z.string().trim().max(4000),
  mode: z.enum(['demo', 'model', 'pending']),
});
const requestSchema = z.strictObject({
  turns: z
    .array(turnSchema)
    .min(1)
    .max(8)
    .refine((turns) =>
      turns.every((turn, i) =>
        i === turns.length - 1
          ? turn.mode === 'pending' && !turn.answer
          : turn.mode !== 'pending' && Boolean(turn.answer),
      ),
    ),
});

export async function POST(request: Request): Promise<Response> {
  return serveLocalRaon(request, {
    schema: requestSchema,
    enableBuild: process.env.YEOUL_LOCAL_MODEL === '1',
    timeoutMs: 15_000,
    run: async ({ turns }, key, signal) => ({
      answer: await askRaon({ key, turns, signal }),
      mode: 'model',
    }),
  });
}
