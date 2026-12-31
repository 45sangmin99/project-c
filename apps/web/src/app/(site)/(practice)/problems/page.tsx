import type { Metadata } from 'next';
import { SiteAssistant } from '@/components/assistant/site-assistant';
import { ProblemTable } from '@/components/problems/problem-table';
import { SiteFooter } from '@/components/site-footer';
import { listProblems } from '@/lib/practice-catalog';
import { currentUser } from '@/lib/server/identity';
import { FeaturedJobs } from '../../home/hiring-board';
import styles from '@/components/problems/problem-list.module.css';

export const metadata: Metadata = { title: '실무 문제' };

export default async function ProblemsPage({
  searchParams,
}: PageProps<'/problems'>) {
  const { q } = await searchParams;
  const query = typeof q === 'string' ? q.trim() : '';
  const [user, problems] = await Promise.all([
    currentUser(),
    listProblems(query),
  ]);
  const catalog = (
    <section className={styles.sheet} aria-labelledby="problem-list-title">
      <ProblemTable key={query} problems={problems} query={query} />
    </section>
  );
  if (user) {
    return <div className={`personal-page ${styles.panel}`}>{catalog}</div>;
  }
  return (
    <>
      <main className={`personal-page ${styles.page}`}>
        <FeaturedJobs fullWidth autoPlayMs={10_000} />
        <div className={`container ${styles.catalog}`}>{catalog}</div>
      </main>
      <SiteAssistant />
      <SiteFooter />
    </>
  );
}
