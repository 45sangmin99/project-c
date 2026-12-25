import type { Metadata } from 'next';
import { ProblemEditor } from '@/components/author/problem-editor';

export const metadata: Metadata = { title: '문제 출제 · AI 백준' };

export default function NewProblemPage() {
  return (
    <main className="pt-[30px] pb-18">
      <ProblemEditor problem={null} />
    </main>
  );
}
