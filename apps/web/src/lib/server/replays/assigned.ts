import { checkAdmin } from '../require-admin';
import { catalog, mean } from './catalog';
import { getProblem } from '@/lib/practice-catalog';

const adminCases = new Set(['M12']);

export async function assignedCases(owner: string) {
  const localExample =
    process.env.NODE_ENV === 'development' &&
    process.env.SPHINX_SQLITE_PATH &&
    process.env.LOCAL_REPLAY_OWNER === owner;
  if (!localExample && !(await checkAdmin(owner))) return [];
  return catalog.filter((item) => adminCases.has(item.id));
}

export function exampleLink(item: (typeof catalog)[number]) {
  return {
    score: mean(item),
    maximum: item.grade.maximum,
    href: '/problems/' + item.problemId + '/result?case=' + item.id,
  };
}

export async function completedExamples(owner: string) {
  const rows = await Promise.all(
    (await assignedCases(owner)).map(async (item) => {
      const problem = await getProblem(item.problemId);
      if (!problem) return null;
      return {
        title: problem.title,
        client: problem.client,
        role: problem.job,
        ...exampleLink(item),
      };
    }),
  );
  return rows.filter((row) => row !== null);
}
export type CompletedExample = Awaited<
  ReturnType<typeof completedExamples>
>[number];
