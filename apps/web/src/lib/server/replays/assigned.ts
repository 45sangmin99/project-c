import { createHash } from 'node:crypto';
import { catalog, mean } from './catalog';
import { getProblem } from '@/lib/practice-catalog';

const assignments: ReadonlyMap<string, readonly string[]> = new Map([]);

export function assignedCases(owner: string) {
  const fingerprint = createHash('sha256')
    .update('practice-replay:v1:' + owner)
    .digest('hex');
  const ids = assignments.get(fingerprint);
  return catalog.filter((item) => ids?.includes(item.id));
}

export async function completedExamples(owner: string) {
  const rows = await Promise.all(
    assignedCases(owner).map(async (item) => {
      const problem = await getProblem(item.problemId);
      if (!problem) return null;
      return {
        title: problem.title,
        client: problem.client,
        role: problem.job,
        score: mean(item),
        maximum: item.grade.maximum,
        href: '/problems/' + item.problemId + '/review?case=' + item.id,
      };
    }),
  );
  return rows.filter((row) => row !== null);
}
export type CompletedExample = Awaited<
  ReturnType<typeof completedExamples>
>[number];
