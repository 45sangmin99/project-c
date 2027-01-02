import { createHash } from 'node:crypto';
import { z } from 'zod';
import { replayEvidence, resolvePromptHighlight } from '@project-c/contracts';
import m12 from './m12.json';

const line = z.int().positive();
const range = z.union([line, z.tuple([line, line]).refine(([a, b]) => a <= b)]);
const file = z.strictObject({
  sha: z.string().regex(/^[a-f0-9]{40}$/),
  path: z.string().regex(/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
});
const key = z.string().regex(/^[a-zA-Z0-9_-]+$/);
const axis = z
  .strictObject({
    points: z.int().nonnegative(),
    maximum: line,
    basis: z.string().min(1),
    feedback: z.string().min(1),
  })
  .refine((a) => a.points <= a.maximum);
export const replayCase = z.strictObject({
  version: z.literal(1),
  id: key,
  problemId: key,
  provider: z.enum(['codex', 'claude']),
  source: file.extend({
    kind: z.literal('github'),
    repository: z.string().regex(/^[\w-]+\/[\w-]+$/),
  }),
  coaching: z
    .strictObject({
      focus: z.string().trim().min(1),
      summary: z.string().trim().min(1),
      next: z.string().trim().min(1),
    })
    .optional(),
  analysis: z.strictObject({ 기술: axis, 의도: axis, 인지: axis }),
  grade: z
    .strictObject({
      method: z.literal('proxy-mean'),
      maximum: line,
      runs: z.array(z.number().nonnegative()).min(1),
    })
    .refine((g) => g.runs.every((n) => n <= g.maximum)),
  steps: z
    .array(
      z
        .strictObject({
          id: key,
          prompt: range,
          highlight: replayEvidence.optional(),
          replies: z.array(range).min(1),
          evidence: file,
          line,
          mark: z.enum(['!!', '!', '!?', '✓', '?!', '??']),
          title: z.string().min(1),
          review: z.string().min(1),
          retry: z.string().nullable(),
          gain: line.optional(),
          criterion: z.string().min(1).optional(),
        })
        .refine((s) => Boolean(s.gain) === Boolean(s.criterion)),
    )
    .min(1)
    .max(200)
    .refine((steps) => new Set(steps.map((s) => s.id)).size === steps.length),
});
export type ReplayCase = z.infer<typeof replayCase>;
export const catalog = [replayCase.parse(m12)];

export function mean({ grade }: ReplayCase) {
  return Number(
    (grade.runs.reduce((sum, n) => sum + n, 0) / grade.runs.length).toFixed(2),
  );
}

type Reference = z.infer<typeof file>;
async function read(repository: string, ref: Reference) {
  const url =
    'https://raw.githubusercontent.com/' +
    repository +
    '/' +
    ref.sha +
    '/' +
    ref.path;
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    cache: 'force-cache',
  });
  if (!res.ok) throw new Error('Missing replay source');
  return res.text();
}

export async function resolveReplay(item: ReplayCase, load = read) {
  const { source, steps } = item;
  const files = new Map<string, Promise<string>>();
  function content(ref: Reference) {
    const cached = files.get(ref.digest);
    if (cached) return cached;
    const value = load(source.repository, ref).then((raw) => {
      if (createHash('sha256').update(raw).digest('hex') !== ref.digest)
        throw new Error('Invalid replay source');
      return raw.replaceAll('\r\n', '\n');
    });
    files.set(ref.digest, value);
    return value;
  }
  const [log, ...texts] = await Promise.all([
    content(source),
    ...steps.map((s) => content(s.evidence).catch(() => null)),
  ]);
  const lines = log.split('\n');
  function excerpt(span: z.infer<typeof range>) {
    const [start, end] = typeof span === 'number' ? [span, span] : span;
    const text = lines
      .slice(start - 1, end)
      .map((l) => l.trimEnd())
      .join('\n')
      .trim();
    if (!text || end > lines.length) throw new Error('Invalid replay excerpt');
    return text;
  }
  const trees: Record<string, Record<string, string>> = {};
  const blobs: Record<string, string> = {};
  const resolved = steps.map(({ replies, ...step }) => ({
    ...step,
    replies: replies.map(excerpt),
  }));
  const scenes = resolved.map(
    ({ prompt, highlight, evidence, ...step }, index) => {
      const text = excerpt(prompt);
      const promptHighlight =
        highlight &&
        resolvePromptHighlight(
          { ...step, turn: index + 1, prompt: text },
          highlight,
          resolved[highlight.outcomeTurn - 1]?.replies.join('\n'),
        );
      const { sha, path, digest } = evidence;
      const tree = (trees[sha] ??= {});
      tree[path] = digest;
      blobs[digest] = texts[index] ?? '파일을 불러오지 못했어요.';
      return {
        ...step,
        prompt: text,
        promptHighlight,
        evidence: { sha, path },
      };
    },
  );
  return {
    caseId: item.id,
    steps: scenes,
    trees,
    blobs,
    icon: item.provider === 'codex' ? 'codex.png' : 'claude.svg',
    score: mean(item),
    maximum: item.grade.maximum,
    author: source.repository.split('/')[0],
  };
}
