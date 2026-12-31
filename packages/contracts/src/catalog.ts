import { z } from 'zod';
import { assessmentType } from './generation.js';
import { workspacePath, workspaceProblem } from './workspaces.js';

export const ATTACHMENT_LIMIT = 100 * 1024 * 1024;
// 브라우저는 서비스와 같은 주소로 전송한다. 프록시의 다른 경로에 영향을 주지 않는다.
export const UPLOAD_PART_SIZE = 512 * 1024;
export const uploadReservation = z.strictObject({
  path: workspacePath.refine((path) => path.length <= 300),
  scope: z.enum(['starter', 'hidden']),
  size: z.int().min(1).max(ATTACHMENT_LIMIT),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
export type UploadReservation = z.infer<typeof uploadReservation>;
export const uploadTicket = z.object({
  uploadId: z.uuid(),
  path: z.string().regex(/^\/api\/problem-uploads\/[0-9a-f-]{36}$/),
});
export const problemRating = z.strictObject({
  stars: z.int().min(1).max(5),
  review: z.string().trim().min(1).max(1000),
});
export type ProblemRating = z.infer<typeof problemRating>;
export const problemSources = z.enum([
  '기업 공개 과제',
  '참가 기록 복원',
  'Sphinx 자체 실습',
  '출제사 해설',
  '대회 공개 문제',
  '공개 벤치마크',
  '회원 출제',
]);
export const problemAudience = z.enum(['공용', '개발자용', '디자이너용']);
export const publicSummary = z.object({
  id: workspaceProblem,
  versionId: z.uuid(),
  number: z.int().positive(),
  source: problemSources,
  audience: problemAudience,
  title: z.string(),
  client: z.string(),
  job: z.string(),
  request: z.string(),
  difficulty: z.enum(['쉬움', '보통', '어려움']).nullable(),
  timeLimitMinutes: z.int().positive(),
  workspace: z.boolean(),
  sourceUrl: z.url({ protocol: /^https$/ }).nullable(),
  keywords: z.array(z.string()),
  hasFollowUp: z.boolean(),
  averageRating: z.number().min(1).max(5).nullable(),
  ratingCount: z.int().nonnegative(),
});
export type PublicSummary = z.infer<typeof publicSummary>;
export const publicCatalog = z.object({
  problems: z.array(publicSummary),
  // DB에서 목록 제외가 결정된 ID는 이전 웹 파일을 통해 다시 노출하지 않는다.
  migrated: z.array(workspaceProblem),
});
export const publicProblem = publicSummary.extend({
  assessmentType: assessmentType.optional(),
  // 기본 자료와 제출 규칙 중 응시 화면에서 쓰는 항목만 허용한다.
  implementation: z
    .object({
      allowed: z.array(z.string()).min(1),
      directory: z.string().optional(),
      requiresBuild: z.boolean().optional(),
    })
    .optional(),
  deliverables: z
    .array(
      z.object({
        label: z.string(),
        paths: z.array(z.string()).min(1),
        exclude: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  submissionLinks: z
    .array(
      z.object({
        label: z.string(),
        excludedHosts: z.array(z.string()).optional(),
        optional: z.boolean().optional(),
      }),
    )
    .optional(),
  acceptFiles: z.boolean().optional(),
  sections: z.array(
    z.object({
      title: z.string(),
      items: z.array(z.string()),
      intro: z.string().optional(),
    }),
  ),
  attachments: z.array(
    z.object({
      path: workspacePath,
      description: z.string(),
      size: z.int().nonnegative(),
    }),
  ),
  statement: z.string().optional(),
});
export type PublicProblem = z.infer<typeof publicProblem>;
export const publication = z.object({
  problemId: workspaceProblem,
  number: z.int().positive(),
  state: z.enum(['PREPARING', 'FAILED', 'PUBLISHED']),
  current: z.boolean(),
  failure: z.string().nullable(),
  currentNumber: z.int().positive().nullable(),
});
export type Publication = z.infer<typeof publication>;
export const publicationStatus = z.object({
  publication: publication.nullable(),
});
export const publishedReviews = z.object({
  versions: z.array(
    z.object({
      number: z.int().positive(),
      current: z.boolean(),
      averageRating: z.number().nullable(),
      ratingCount: z.int().nonnegative(),
    }),
  ),
  reviews: z.array(
    problemRating.extend({
      number: z.int().positive(),
      createdAt: z.iso.datetime(),
    }),
  ),
});
