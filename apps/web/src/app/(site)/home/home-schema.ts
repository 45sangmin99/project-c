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

export const windowTitles = {
  calendar: '달력',
  jobs: '채용 공고',
  history: '연습 기록',
  analysis: '연습 현황',
  problems: '문제 찾기',
} as const;
const length = z.number().positive().max(65536);
const coordinate = z.number().min(-65536).max(65536);
const desktopSchema = z.strictObject({ width: length, height: length });
/** 열린 창. 새로 고쳐도 남도록 탭에 저장한다. */
export const paneSchema = z.strictObject({
  kind: z.enum(['calendar', 'jobs', 'history', 'analysis', 'problems']),
  box: desktopSchema.extend({ x: coordinate, y: coordinate }),
  date: z.iso.date().optional(),
  query: z.string().max(100).optional(),
  role: z.string().max(100).optional(),
});
export const goalSchema = z
  .strictObject({ company: term.optional(), role: term.optional() })
  .refine((goal) => Boolean(goal.company || goal.role));
export type Goal = z.infer<typeof goalSchema>;
export const goalReplySchema = z.strictObject({ goal: goalSchema.nullable() });
export type Desktop = z.infer<typeof desktopSchema>;
export type Pane = z.infer<typeof paneSchema>;
export type Box = Pane['box'];
