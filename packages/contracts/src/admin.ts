import { z } from 'zod';
import { problemContentSchema, reviewNoteSchema } from './authoring.js';

// 서비스 관리자의 운영 화면. 지원자의 이름, 응시 기록, 영상은 어떤 응답에도 넣지 않는다.

const dateTimeSchema = z.iso.datetime();
const countSchema = z.int().nonnegative();

export const adminOverviewSchema = z.object({
  memberCount: countSchema,
  /** 가입일을 저장하기 전에 가입한 회원은 세지 않는다. */
  newMemberCount: countSchema,
  organizationCount: countSchema,
  /** 여러 기업에 속한 사람도 한 번만 센다. */
  reviewerCount: countSchema,
  examCount: countSchema,
  openExamCount: countSchema,
  applicants: z.object({
    notStarted: countSchema,
    inProgress: countSchema,
    completed: countSchema,
  }),
});
export type AdminOverview = z.infer<typeof adminOverviewSchema>;

const providerSchema = z.enum(['google', 'github']);

export const adminMemberSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  provider: providerSchema,
  isAdmin: z.boolean(),
  /** 가입일을 저장하기 전에 가입했으면 null이다. */
  joinedAt: dateTimeSchema.nullable(),
  /** 담당자로 속한 기업 */
  organizations: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type AdminMember = z.infer<typeof adminMemberSchema>;

export const adminMembersSchema = z.object({
  /** 최근에 가입한 순서 */
  members: z.array(adminMemberSchema),
  /** 너무 많아 뒤를 잘랐는지 */
  hasMore: z.boolean(),
});
export type AdminMembers = z.infer<typeof adminMembersSchema>;

export const adminMemberQuerySchema = z.object({
  /** 이름의 일부 */
  q: z.string().trim().max(100).default(''),
});
export type AdminMemberQuery = z.infer<typeof adminMemberQuerySchema>;

export const ORGANIZATION_TEXT_LIMITS = { name: 60, contact: 100 } as const;

export const organizationInputSchema = z.object({
  name: z.string().trim().min(1).max(ORGANIZATION_TEXT_LIMITS.name),
  /** 지원자의 응시 화면에 나오는 채용 담당자의 연락처 */
  contact: z.string().trim().min(1).max(ORGANIZATION_TEXT_LIMITS.contact),
});
export type OrganizationInput = z.infer<typeof organizationInputSchema>;

export const adminOrganizationSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  contact: z.string(),
  examCount: countSchema,
  reviewers: z.array(
    z.object({ id: z.uuid(), name: z.string(), provider: providerSchema }),
  ),
});
export type AdminOrganization = z.infer<typeof adminOrganizationSchema>;

export const adminOrganizationsSchema = z.object({
  organizations: z.array(adminOrganizationSchema),
});
export type AdminOrganizations = z.infer<typeof adminOrganizationsSchema>;

/** 관리자는 공개를 신청한 적이 있는 문제만 본다. */
const reviewStateSchema = z.enum(['waiting', 'returned', 'approved']);

export const adminProblemSummarySchema = z.object({
  id: z.uuid(),
  title: z.string(),
  authorName: z.string(),
  state: reviewStateSchema,
  requestedAt: dateTimeSchema,
  /** 아직 처리하지 않았으면 null이다. */
  decidedAt: dateTimeSchema.nullable(),
});
export type AdminProblemSummary = z.infer<typeof adminProblemSummarySchema>;

export const adminProblemsSchema = z.object({
  /** 먼저 신청한 순서 */
  waiting: z.array(adminProblemSummarySchema),
  /** 최근에 처리한 순서 */
  decided: z.array(adminProblemSummarySchema),
});
export type AdminProblems = z.infer<typeof adminProblemsSchema>;

export const adminProblemSchema = adminProblemSummarySchema.extend({
  content: problemContentSchema,
  /** 마지막으로 돌려보낼 때 적은 것 */
  notes: z.array(reviewNoteSchema),
});
export type AdminProblem = z.infer<typeof adminProblemSchema>;

/** 화면에서 본 신청의 시각. 그사이에 다른 신청으로 바뀌었으면 409로 거절한다. */
const requestedAtSchema = dateTimeSchema;

export const approveProblemSchema = z.object({
  requestedAt: requestedAtSchema,
});
export type ApproveProblem = z.infer<typeof approveProblemSchema>;

export const REVIEW_ASK_LIMIT = 500;

export const returnProblemSchema = z.object({
  requestedAt: requestedAtSchema,
  notes: z
    .array(
      z.object({
        place: z.string().max(40),
        ask: z.string().trim().min(1).max(REVIEW_ASK_LIMIT),
      }),
    )
    .min(1)
    .max(30)
    .refine(
      (notes) => new Set(notes.map(({ place }) => place)).size === notes.length,
    ),
});
export type ReturnProblem = z.infer<typeof returnProblemSchema>;
