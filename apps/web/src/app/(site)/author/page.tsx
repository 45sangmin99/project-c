import type { Metadata } from 'next';
import { sampleMyProblems } from '@/app/sample-my-problems';
import { MyProblems } from '@/components/author/my-problems';

export const metadata: Metadata = { title: '문제 출제' };

export default function AuthorPage() {
  return (
    <main className="sphinx-page">
      <MyProblems initialProblems={sampleMyProblems} />
    </main>
  );
}
