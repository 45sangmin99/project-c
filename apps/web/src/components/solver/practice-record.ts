import { z } from 'zod';
import type { AttemptState } from '../attempt/attempt-status';
import { desktopAccess } from './desktop-client';
import { loadValue, persist } from './attempt-store';
import { studioSchema } from './solver';

const recordSchema = z.object({
  submittedAt: z.number(),
  usedSeconds: z.number().nonnegative().nullable(),
  studio: studioSchema,
  answers: z.array(z.string()).nullable(),
  implementation: z
    .object({
      languages: z.array(z.string()),
      missing: z.array(z.string()),
    })
    .optional(),
});
export type PracticeRecord = z.infer<typeof recordSchema>;

function demoState(id: string): AttemptState {
  try {
    const draft = localStorage.getItem('project-c:solver:practice:' + id);
    if (draft) {
      const { submitted, deadline } = z
        .object({ submitted: z.boolean(), deadline: z.number().nullable() })
        .parse(JSON.parse(draft));
      if (!submitted) return deadline === null ? 'paused' : 'in-progress';
    }
    const raw = localStorage.getItem('project-c:submission:' + id);
    if (raw)
      return recordSchema.parse(JSON.parse(raw)).answers
        ? 'completed'
        : 'submitted';
  } catch {
    return 'not-started';
  }
  return 'not-started';
}

export async function practiceStates(
  ids: string[],
): Promise<Record<string, AttemptState>> {
  try {
    const { owner } = await desktopAccess();
    if (!owner) return Object.fromEntries(ids.map((id) => [id, demoState(id)]));
    const response = await fetch(
      '/api/attempt?' + new URLSearchParams({ owner }),
      { cache: 'no-store' },
    );
    if (!response.ok) return {};
    return z
      .object({
        states: z.record(
          z.string(),
          z.enum(['paused', 'in-progress', 'submitted', 'completed']),
        ),
      })
      .parse(await response.json()).states;
  } catch {
    return {};
  }
}

export async function readPracticeRecord(
  id: string,
  options: { expectedOwner?: string | null; isSample?: boolean } = {},
) {
  const { owner } = await desktopAccess();
  if (options.expectedOwner !== undefined && owner !== options.expectedOwner) {
    throw new Error('계정이 변경되었습니다.');
  }
  // 1001~1010 데모는 풀이 기록 없이 현재 탭에 답변만 둔다.
  if (!owner && options.isSample) {
    return { owner, record: null };
  }
  const raw = await loadValue(owner, 'project-c:submission:' + id);
  return { owner, record: recordSchema.nullable().parse(raw) };
}

export function savePracticeRecord(
  owner: string | null,
  id: string,
  record: PracticeRecord,
) {
  return persist(
    owner,
    'project-c:submission:' + id,
    record,
    record.answers ? record.submittedAt : undefined,
  );
}
