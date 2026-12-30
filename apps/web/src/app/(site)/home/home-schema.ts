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
export const programSchema = z.string().trim().min(20).max(24000);
export const homeResponseSchema = z.strictObject({
  today: z.iso.date(),
  program: z.union([programSchema, z.literal('')]),
  jobs: z.array(homeRowSchema),
  problems: z.array(homeRowSchema),
});
export type Surface = z.infer<typeof homeResponseSchema>;
export type AppState = Record<string, unknown>;
export type Interaction = { code: string; value: string; checked: boolean };

export const windowTitles = {
  calendar: '달력',
  jobs: '채용 공고',
  history: '연습 기록',
  analysis: '연습 현황',
  problems: '문제 찾기',
  custom: '라온',
} as const;
const kinds = z.enum([
  'calendar',
  'jobs',
  'history',
  'analysis',
  'problems',
  'custom',
]);
const length = z.number().positive().max(65536);
const coordinate = z.number().min(-65536).max(65536);
export const desktopSchema = z.strictObject({ width: length, height: length });
export const windowInfoSchema = z.strictObject({
  kind: kinds,
  title: z.string().trim().min(1).max(60),
  box: desktopSchema.extend({ x: coordinate, y: coordinate }),
  date: z.iso.date().optional(),
  query: z.string().max(100).optional(),
  role: z.string().max(100).optional(),
});
export const placementSchema = z.strictObject({
  position: z
    .enum([
      'top-left',
      'top',
      'top-right',
      'left',
      'center',
      'right',
      'bottom-left',
      'bottom',
      'bottom-right',
    ])
    .optional(),
  size: z
    .enum(['small', 'medium', 'large', 'half', 'full', 'larger', 'smaller'])
    .optional(),
  x: coordinate.optional(),
  y: coordinate.optional(),
  dx: coordinate.optional(),
  dy: coordinate.optional(),
  width: length.optional(),
  height: length.optional(),
});
export const changeSchema = z.strictObject({
  target: z.enum([...kinds.options, 'active']),
  action: z.enum(['open', 'update', 'close', 'focus']),
  ...placementSchema.shape,
  date: z.iso.date().optional(),
  companyOrRole: z.string().trim().max(100).optional(),
});
export const goalSchema = z
  .strictObject({ company: term.optional(), role: term.optional() })
  .refine((goal) => Boolean(goal.company || goal.role));
export type Goal = z.infer<typeof goalSchema>;
export const workspaceResponseSchema = homeResponseSchema.extend({
  changes: z.array(changeSchema).max(12),
  goal: goalSchema.optional(),
  title: z.string().trim().min(1).max(60).optional(),
});
export type WindowInfo = z.infer<typeof windowInfoSchema>;
export type WindowChange = z.infer<typeof changeSchema>;
export type Desktop = z.infer<typeof desktopSchema>;
export type Box = WindowInfo['box'];
