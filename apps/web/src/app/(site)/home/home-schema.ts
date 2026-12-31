import { z } from 'zod';

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);
export const homeRowSchema = z.object({
  id,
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
export const goalReplySchema = z.strictObject({ goal: goalSchema.nullable() });
