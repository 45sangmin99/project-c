import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { cache } from 'react';
import { z } from 'zod';
import { practiceReviews, type PracticeReview } from './practice-review';
import { getTossStatement, TOSS_CHALLENGE } from './toss-statement';
import { getGitHubStatement } from './github-statement';
import { isPracticeSource } from './practice-source';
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
  keywords: z.array(text).optional(),
  client: text,
  job: text,
  difficulty: z.enum(DIFFICULTIES).optional(),
  timeLimitMinutes: z.number().int().positive().optional(),
  acceptFiles: z.boolean().optional(),
  submissionLinks: z
    .array(
      z.object({
        label: text,
        excludedHosts: z.array(text).optional(),
        optional: z.boolean().optional(),
      }),
    )
    .default([]),
  request: text,
  sourceUrl: z
    .url({ protocol: /^https$/ })
    .refine(isPracticeSource)
    .nullable(),
  sections: z
    .array(
      z
        .object({
          title: text,
          items: z.array(text).min(1),
          collectAnswers: z
            .union([
              z.boolean(),
              z.object({
                format: z.enum([
                  'text',
                  'english',
                  'integer',
                  'decimal',
                  'json-array',
                  'single',
                  'multiple',
                ]),
                optional: z.boolean().optional(),
                maxLength: z.number().int().positive().optional(),
              }),
            ])
            .optional(),
          intro: text.optional(),
        })
        .refine(({ collectAnswers, items, intro }) => {
          if (
            typeof collectAnswers !== 'object' ||
            !['single', 'multiple'].includes(collectAnswers.format)
          )
            return true;
          return (
            Boolean(intro) &&
            items.length >= 2 &&
            new Set(items).size === items.length &&
            items.every((item) => !item.includes('\n'))
          );
        }),
    )
    .min(1),
  originalMarkdown: z.boolean().optional(),
  supplementalMarkdown: z
    .array(pathSchema.refine((path) => /^[a-zA-Z0-9_./-]+\.md$/.test(path)))
    .max(8)
    .optional(),
  implementation: z
    .object({
      allowed: z.array(text).min(1),
      requiresBuild: z.boolean().optional(),
      directory: text.optional(),
    })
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
  questions: z.array(text).length(5).default([]),
  files: z.literal('files.json').optional(),
});
export type PracticeManifest = z.infer<typeof manifestSchema> & {
  readonly review: PracticeReview;
  readonly statement?: string;
};
const resourcesSchema = z.array(
  z.object({
    path: pathSchema,
    text: z.string().refine((value) => value.trim().length > 0),
    editable: z.boolean(),
  }),
);

async function readLocalFile(path: string): Promise<unknown> {
  return JSON.parse(
    await readFile(join(process.cwd(), 'public/problems', path), 'utf8'),
  );
}

/** 파일 이름은 목록과 검증한 manifest에서만 가져온다. */
async function readProblemFile(path: string): Promise<unknown> {
  const origin = process.env.PROBLEM_BASE_URL;
  if (!origin) return readLocalFile(path);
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
  indexSchema
    .parse(await readProblemFile('index.json'))
    .filter((id) => practiceReviews.has(id)),
);
const readManifest = cache(async (id: string): Promise<PracticeManifest> => {
  const review = practiceReviews.get(id);
  if (!review) throw new Error(`검토되지 않은 문제입니다. ${id}`);
  const path = `${id}/manifest.json`;
  const data = await readProblemFile(path);
  // 이전 배포본은 timeNote가 필수였고 지문 안에 자체 연습 지시가 들어 있었다.
  const legacy =
    process.env.PROBLEM_BASE_URL &&
    typeof data === 'object' &&
    data !== null &&
    'timeNote' in data;
  const manifest = manifestSchema.parse(
    legacy ? await readLocalFile(path) : data,
  );
  if ((manifest.sourceUrl === null) !== (review.basis === 'Sphinx 자체 실습')) {
    throw new Error(`문제의 공개 출처를 확인하세요. ${id}`);
  }
  // 과거 외부 과제에 붙었던 자체 회고 문항은 다시 노출하지 않는다.
  return {
    ...manifest,
    questions: manifest.sourceUrl ? [] : manifest.questions,
    review,
  };
});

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
    audience: manifest.review.audience,
    basis: manifest.review.basis,
    hasFollowUp: manifest.questions.length > 0,
    timeLimitMinutes: timeLimitMinutes ?? null,
    state: 'not-started' as const,
    averageScore: null,
  };
}
export type CatalogEntry = ReturnType<typeof summarize>;

export async function listProblems(query = ''): Promise<CatalogEntry[]> {
  const entries = await Promise.all(
    (await readIndex()).map(async (id) => ({
      id,
      manifest: await readManifest(id),
    })),
  );
  const words = query.trim().toLowerCase().split(/\s+/);
  return entries
    .filter(({ id, manifest }) => {
      // 과거 풀이와 리포트는 ID로 계속 열되, 새 문제 선택에는 기업 원문만 노출한다.
      if (
        manifest.review.basis !== '기업 공개 과제' ||
        (!manifest.originalMarkdown && manifest.sourceUrl !== TOSS_CHALLENGE)
      ) {
        return false;
      }
      const { title, client, job, request, review, keywords = [] } = manifest;
      const terms = [
        id,
        title,
        client,
        job,
        request,
        review.audience,
        review.basis,
        ...keywords,
      ]
        .join(' ')
        .toLowerCase()
        .replace(/\s/g, '');
      return words.every((word) => terms.includes(word));
    })
    .map(({ id, manifest }) => summarize(id, manifest));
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

/** 한국어 공개 지문을 상세와 풀이에서 함께 쓴다. */
export async function getProblemWithStatement(
  id: string,
  withFiles = false,
): Promise<ProblemDetails | undefined> {
  const problem = await getProblem(id, withFiles);
  const practice = problem?.practice;
  if (problem && practice?.sourceUrl === TOSS_CHALLENGE) {
    const original = await getTossStatement(practice);
    return { ...problem, ...summarize(id, original), practice: original };
  }
  if (!problem || !practice?.originalMarkdown || !practice.sourceUrl) {
    return problem;
  }
  const statement = await getGitHubStatement(practice);
  return statement
    ? { ...problem, practice: { ...practice, statement } }
    : problem;
}
