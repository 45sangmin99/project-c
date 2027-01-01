import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ProblemEditor } from '@/components/author/problem-editor';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '문제 출제' };

export default async function NewProblemPage() {
  if (!(await requireLogin('/author/new'))) {
    redirect('/author');
  }
  return (
    <main className="personal-page pt-9 pb-16 max-md:pt-6">
      <ProblemEditor
        problem={null}
        catalog={process.env.PROBLEM_CATALOG_ENABLED === 'true'}
      />
    </main>
  );
}
