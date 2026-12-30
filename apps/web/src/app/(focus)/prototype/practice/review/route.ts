import { renderReplay } from '@/components/solver/replay/render';
import { readFile } from 'node:fs/promises';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { z } from 'zod';

const strings = z.record(z.string(), z.string());
const sample = z.object({
  score: z.number(),
  blobs: strings,
  trees: z.record(z.string(), strings),
  steps: z
    .array(
      z.object({
        prompt: z.string(),
        replies: z.array(z.string()).min(1).optional(),
        mark: z.string(),
        gain: z.number().optional(),
        criterion: z.string().optional(),
        title: z.string(),
        review: z.string(),
        retry: z.string().nullable(),
        line: z.number(),
        evidence: z.object({
          path: z.string(),
          sha: z.string(),
        }),
      }),
    )
    .min(1),
});
export async function GET(request: Request) {
  if (process.env.NODE_ENV !== 'development') notFound();
  await connection();
  const selected = new URL(request.url).searchParams.get('case');
  const caseId = selected === 'M10' || selected === 'M02' ? selected : 'M12';
  const files = {
    M10: '.local/review.json',
    M02: '.local/review-m02.json',
    M12: '.local/review-m12.json',
  };
  const [manifest, raw] = await Promise.all([
    readFile('public/problems/musinsa/manifest.json', 'utf8'),
    readFile(files[caseId], 'utf8').catch(() => null),
  ]);
  if (!raw) notFound();
  return renderReplay({
    problem: JSON.parse(manifest),
    caseId,
    icon: caseId === 'M12' ? 'codex.png' : 'claude.svg',
    ...sample.parse(JSON.parse(raw)),
  });
}
