import type { Metadata } from 'next';
import { ProblemEditor } from '@/components/author/problem-editor';

export const metadata: Metadata = { title: '문제 출제' };

export default function NewProblemPage() {
  return (
    <main className="sphinx-page pt-9 pb-16 max-md:pt-6">
      <ProblemEditor problem={null} />
    </main>
  );
}
