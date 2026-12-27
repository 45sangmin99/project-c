import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cache } from 'react';
import { z } from 'zod';
import { findSampleProblem } from '../app/sample-problems';
import {
  DIFFICULTIES,
  type ProblemDetails,
} from '../components/problems/problem';

const text = z.string().trim().min(1);
const identifier = z.string().regex(/^[a-z][a-z0-9-]*$/);
const pathSchema = text.refine((path) =>
  path
    .split('/')
    .every(
      (part) =>
        part !== '' && part !== '.' && part !== '..' && !part.includes('\\'),
    ),
);
const indexSchema = z
  .array(identifier)
  .refine((ids) => new Set(ids).size === ids.length);

const manifestSchema = z.object({
  title: text,
  client: text,
  job: text,
  difficulty: z.enum(DIFFICULTIES),
  timeLimitMinutes: z.number().int().positive(),
  timeNote: text,
  request: text,
  sourceUrl: z
    .url({ protocol: /^https$/, hostname: /^github\.com$/ })
    .nullable(),
  sections: z
    .array(z.object({ title: text, items: z.array(text).min(1) }))
    .min(1),
  criteria: z.array(text).min(1),
  starters: z.array(pathSchema).min(1),
  languages: z
    .array(z.object({ name: text, files: z.array(pathSchema).min(1) }))
    .min(1)
    .optional(),
  deliverables: z
    .array(
      z.object({
        label: text,
        paths: z.array(text).min(1),
        exclude: z.array(text).optional(),
      }),
    )
    .optional(),
  questions: z.array(text).length(5),
  files: z.literal('files.json').optional(),
});
export type PracticeManifest = z.infer<typeof manifestSchema>;
const resourcesSchema = z.array(
  z.object({ path: pathSchema, text: z.string(), editable: z.boolean() }),
);

/** 파일 이름은 목록과 검증한 manifest에서만 가져온다. */
async function readProblemFile(path: string): Promise<unknown> {
  const origin = process.env.PROBLEM_BASE_URL;
  if (!origin) {
    return JSON.parse(
      await readFile(join(process.cwd(), 'public/problems', path), 'utf8'),
    );
  }
  const base = z.url({ protocol: /^https?$/ }).parse(origin);
  const response = await fetch(
    new URL(path, base.endsWith('/') ? base : base + '/'),
    {
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) {
    throw new Error(
      `문제 파일을 읽지 못했습니다. ${path} (HTTP ${response.status})`,
    );
  }
  return response.json();
}

const readIndex = cache(async () =>
  indexSchema.parse(await readProblemFile('index.json')),
);
const readManifest = cache(async (id: string) =>
  manifestSchema.parse(await readProblemFile(`${id}/manifest.json`)),
);

function summarize(id: string, manifest: PracticeManifest) {
  const { title, client, request, difficulty, job, timeLimitMinutes } =
    manifest;
  return {
    id,
    title,
    client,
    request,
    difficulty,
    job,
    timeLimitMinutes,
    state: 'not-started' as const,
    averageScore: null,
  };
}
export type CatalogEntry = ReturnType<typeof summarize>;

export async function listProblems(query = ''): Promise<CatalogEntry[]> {
  const entries = await Promise.all(
    (await readIndex()).map(async (id) =>
      summarize(id, await readManifest(id)),
    ),
  );
  const words = query.trim().toLowerCase().split(/\s+/);
  return entries.filter(({ id, title, client, job, request }) => {
    const terms = [id, title, client, job, request]
      .join(' ')
      .toLowerCase()
      .replace(/\s/g, '');
    return words.every((word) => terms.includes(word));
  });
}

export async function getProblem(
  id: string,
  withFiles = false,
): Promise<ProblemDetails | undefined> {
  // 과거 초대장과 리포트의 숫자 링크는 유지하되 공개 목록에는 노출하지 않는다.
  if (/^\d+$/.test(id)) {
    return findSampleProblem(id);
  }
  if (!(await readIndex()).includes(id)) {
    return undefined;
  }
  const practice = await readManifest(id);
  const files =
    withFiles && practice.files
      ? resourcesSchema.parse(await readProblemFile(`${id}/${practice.files}`))
      : [];
  return {
    ...summarize(id, practice),
    practice,
    materials: files.map((file) => ({
      ...file,
      description: file.editable ? '편집 가능한 시작 파일' : '제공 자료',
    })),
  };
}
