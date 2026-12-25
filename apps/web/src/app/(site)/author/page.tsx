import type { Metadata } from 'next';
import { sampleMyProblems } from '@/app/sample-my-problems';
import { MyProblems } from '@/components/author/my-problems';

export const metadata: Metadata = { title: '내 문제 · AI 백준' };

export default function AuthorPage() {
  return (
    <main>
      <MyProblems initialProblems={sampleMyProblems} />
    </main>
  );
}
