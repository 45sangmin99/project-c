import type { Assessment, HiringData } from '@project-c/contracts';
import { blankAssessment } from '../../../../components/company/assessment/examples';
export const phases = ['미응시', '응시 중', '제출 완료', '채점 완료'] as const;
export type Entry = HiringData['entries'][number] & { examName?: string };
export type Flow =
  | { mode: 'send'; ids: string[]; draft?: Assessment }
  | { mode: 'status' | 'results' };
export function localDate(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function canRemind(
  entry: Pick<Entry, 'state' | 'reminded' | 'start' | 'end'>,
  now: number,
) {
  return (
    entry.state === '미응시' &&
    !entry.reminded &&
    new Date(entry.start).getTime() <= now &&
    now < new Date(entry.end).getTime()
  );
}
export function canSendAt(start: string, end: string, now: number) {
  const deadline = new Date(end).getTime();
  return new Date(start).getTime() < deadline && deadline > now;
}

export function openingAssessment(
  opening: HiringData['jobs'][number],
  deadline = localDate(4).slice(0, 10),
): Assessment {
  const role = opening.title
    .replace(/^\[.*?\]\s*(?:\d{4}\s*)?/, '')
    .replace(/\s*채용$/, '');
  return {
    ...blankAssessment(crypto.randomUUID(), new Date()),
    deadline,
    jobRole: role,
    jobDescription: opening.description,
    idealCandidate: opening.idealCandidate,
    title: role + ' 실무 평가',
  };
}
