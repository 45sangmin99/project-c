import { recordFilterSchema } from '@project-c/contracts';
import { z } from 'zod';

const term = z.string().trim().max(120);
export const recordSearchSchema = recordFilterSchema
  .extend({
    source: z.enum(['서류', 'AI', '메모']),
    field: z.enum(['prompt', 'decision', 'proof', 'limit']).optional(),
  })
  .refine(
    (filter) =>
      (filter.terms.length > 0 ||
        !!filter.exclude?.length ||
        !!filter.evidence) &&
      (!filter.field || filter.source === 'AI'),
  );
export type RecordSearch = z.infer<typeof recordSearchSchema>;
export const jobStep = z.object({
  from: z.enum(['all', 'last', 'selected', 'previous']).default('all'),
  stage: term.optional(),
  state: term.optional(),
  role: term.optional(),
  roles: z.array(term).max(40).optional(),
  ties: z.boolean().optional(),
  tiedMetric: term.optional(),
  stats: z.enum(['count', 'mean', 'median', 'both']).optional(),
  table: z.boolean().optional(),
  listAll: z.boolean().optional(),
  who: term.optional(),
  memo: term.optional(),
  records: recordSearchSchema.optional(),
  metric: term.default('서류'),
  min: z.coerce.number().optional(),
  max: z.coerce.number().optional(),
  conditions: z
    .array(
      z.object({
        metric: term,
        relative: z.enum(['below', 'above']).optional(),
        min: z.coerce.number().optional(),
        max: z.coerce.number().optional(),
        gt: z.coerce.number().optional(),
        lt: z.coerce.number().optional(),
      }),
    )
    .max(8)
    .default([]),
  order: z.enum(['high', 'low', 'none']).default('none'),
  take: z.coerce.number().int().min(1).max(5000).optional(),
  group: z.enum(['전형', '직무', '상태', '없음']).default('없음'),
  show: z.enum(['list', 'summary', 'compare', 'text']).default('list'),
  action: z
    .enum([
      'select',
      'csv',
      'move',
      'interview',
      'accept',
      'invite',
      'note',
      'reject',
      'none',
    ])
    .default('none'),
  proposal: z.enum(['create', 'revise']).optional(),
  writer: z.enum(['analysis', 'interview', 'draft', 'advisor']).optional(),
  brief: z.string().max(800).optional(),
});
export const jobPlan = z.object({ steps: z.array(jobStep).min(1).max(5) });
export type Step = z.infer<typeof jobStep>;
