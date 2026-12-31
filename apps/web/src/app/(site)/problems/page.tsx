import type { Metadata } from 'next';
import { ProblemSearch } from '@/components/problems/problem-search';
import { ProblemTable } from '@/components/problems/problem-table';
import { listProblems } from '@/lib/practice-catalog';
import { FeaturedJobs } from '../home/hiring-board';
import styles from '@/components/problems/problem-list.module.css';

export const metadata: Metadata = { title: '실무 문제' };

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q, group } = await searchParams;
  const selected = group === 'sphinx' ? 'sphinx' : 'company';
  const query = typeof q === 'string' ? q.trim() : '';
  // 공개 목록에 이미 포함된 문제만 출처에 따라 나눈다.
  const company = [];
  const sphinx = [];
  for (const problem of await listProblems(query)) {
    if (
      problem.basis === '기업 공개 과제' ||
      problem.basis === '참가 기록 복원' ||
      problem.basis === '출제사 해설'
    ) {
      company.push(problem);
    } else {
      sphinx.push(problem);
    }
  }
  return (
    <main className={`personal-page ${styles.page}`}>
      <FeaturedJobs fullWidth autoPlayMs={10_000} />
      <div className="container">
        <ProblemSearch query={query} group={selected} />
        <section className={styles.sheet} aria-labelledby="problem-list-title">
          <ProblemTable
            key={selected + ':' + query}
            problems={selected === 'company' ? company : sphinx}
            query={query}
            group={selected}
            counts={{ company: company.length, sphinx: sphinx.length }}
          />
        </section>
      </div>
    </main>
  );
}
