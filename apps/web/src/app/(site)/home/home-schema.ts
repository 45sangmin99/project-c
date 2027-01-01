import { z } from 'zod';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const homeRowSchema = z.object({
  id,
  attemptId: z.uuid().optional(),
  workspace: z.boolean().optional(),
  problemId: id.optional(),
  company: z.string().optional(),
  position: z.string().optional(),
  role: z.string().optional(),
  start: z.iso.date().optional(),
  deadline: z.iso.date().optional(),
  stage: z.string().optional(),
  detail: z.string().optional(),
  jobUrl: z.url({ protocol: /^https$/ }).optional(),
  logo: z
    .string()
    .regex(/^\/companies\/[a-zA-Z0-9_.-]+$/)
    .optional(),
  client: z.string().optional(),
  title: z.string().optional(),
  duration: z.number().optional(),
  brief: z.string().optional(),
  state: z
    .enum(['paused', 'in-progress', 'submitted', 'completed', 'new'])
    .optional(),
  submitted: z.iso.date().optional(),
  hasFollowUp: z.boolean().optional(),
});
export type HomeRow = z.infer<typeof homeRowSchema>;

export const sourceSchema = z.enum([
  'jobs',
  'problems',
  'attempts',
  'pending',
  'selection',
]);
const term = z.string().trim().min(1).max(100);
export const recordsFilterSchema = z.strictObject({
  query: term.optional(),
  companies: z.array(term).min(1).max(6).optional(),
  thisWeek: z.boolean().optional(),
  problemId: id.optional(),
});
export const surfaceSchema = z.strictObject({
  today: z.iso.date(),
  jobs: z.array(homeRowSchema),
  problems: z.array(homeRowSchema),
});
export type Surface = z.infer<typeof surfaceSchema>;

export const goalSchema = z
  .strictObject({ company: term.optional(), role: term.optional() })
  .refine((goal) => Boolean(goal.company || goal.role));
export type Goal = z.infer<typeof goalSchema>;
const ROLE_NAME =
  /^(?:(?:ai|ml|웹|앱|게임|데이터|서버|클라우드|시스템|신입|주니어|시니어)\s*)*(?:백\s?엔드|프[론런]트\s?엔드|풀\s?스택|모바일|안드로이드|ios|인프라|데브옵스|devops|디자인|디자이너|기획자?|마케팅|마케터|개발자?|엔지니어|분석가|설계|pm|po)(?:\s*(?:개발자?|엔지니어|디자이너|직무|분야))*$/i;

/** 모델이 직무를 회사로 적는 일이 있어 바로잡는다. "백엔드"라는 회사의 문제를 찾게 된다. */
export function correctGoal(goal: Goal): Goal {
  const { company, role } = goal;
  return company && ROLE_NAME.test(company.trim())
    ? { role: role ?? company }
    : goal;
}

export const goalReplySchema = z.strictObject({ goal: goalSchema.nullable() });
