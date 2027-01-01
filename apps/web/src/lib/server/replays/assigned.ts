import { catalog, mean } from './catalog';
import { getProblem } from '@/lib/practice-catalog';

// 로그인한 회원에게 공통으로 제공한다. 개인 제출이나 순위 데이터에는 쓰지 않는다.
export function assignedCases(owner: string) {
  if (!owner) return [];
  return catalog.filter(
    (item) => item.problemId === 'musinsa' && item.id === 'M12',
  );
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
    assignedCases(owner).map(async (item) => {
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
