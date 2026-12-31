import { MusinsaPreview } from '@/components/problems/musinsa-preview';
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
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  const problems = await listProblems(query);
  return (
    <MusinsaPreview>
      <main className={`personal-page ${styles.page}`}>
        <FeaturedJobs fullWidth autoPlayMs={10_000} />
        <div className="container">
          <ProblemSearch query={query} />
          <section
            className={styles.sheet}
            aria-labelledby="problem-list-title"
          >
            <ProblemTable key={query} problems={problems} query={query} />
          </section>
        </div>
      </main>
    </MusinsaPreview>
  );
}
