import { z } from 'zod';
import type { AttemptState } from '../attempt/attempt-status';
import { studioSchema } from './solver';

const recordSchema = z.object({
  submittedAt: z.number(),
  sandboxVersion: z.string().optional(),
  usedSeconds: z.number().nonnegative(),
  studio: studioSchema,
  answers: z.array(z.string()).nullable(),
});
export type PracticeRecord = z.infer<typeof recordSchema>;

export function getPracticeState(id: string): AttemptState {
  try {
    const draft = localStorage.getItem('project-c:solver:practice:' + id);
    if (draft) {
      const { submitted, deadline } = z
        .object({ submitted: z.boolean(), deadline: z.number().nullable() })
        .parse(JSON.parse(draft));
      if (!submitted) {
        return deadline === null ? 'paused' : 'in-progress';
      }
    }
    const record = readPracticeRecord(id);
    if (record) {
      return record.answers ? 'completed' : 'submitted';
    }
  } catch {
    return 'not-started';
  }
  return 'not-started';
}

export function readPracticeRecord(id: string): PracticeRecord | null {
  try {
    const raw = localStorage.getItem('project-c:submission:' + id);
    return raw ? recordSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function savePracticeRecord(
  id: string,
  record: PracticeRecord,
): boolean {
  try {
    localStorage.setItem('project-c:submission:' + id, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}
