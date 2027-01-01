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
  const { q, group } = await searchParams;
  const selected = group === 'sphinx' ? 'sphinx' : 'company';
  const query = typeof q === 'string' ? q.trim() : '';
  const [user, problems] = await Promise.all([
    currentUser(),
    listProblems(query),
  ]);
  // 공개 목록에 이미 포함된 문제만 출처에 따라 나눈다.
  const company = [];
  const sphinx = [];
  for (const problem of problems) {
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
  const catalog = (
    <section className={styles.sheet} aria-labelledby="problem-list-title">
      <ProblemTable
        isMember={!!user}
        key={selected + ':' + query}
        problems={selected === 'company' ? company : sphinx}
        query={query}
        group={selected}
        counts={{ company: company.length, sphinx: sphinx.length }}
      />
    </section>
  );
  if (user) {
    return (
      <div className={`personal-page ${styles.panel}`}>
        <div className={styles.browse}>
          <FeaturedJobs />
          {catalog}
        </div>
      </div>
    );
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
