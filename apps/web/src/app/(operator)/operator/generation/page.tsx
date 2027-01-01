import type { Metadata } from 'next';
import { GenerationPanel } from '@/components/operator/generation-panel';
import { requireAdmin } from '@/lib/server/require-admin';

export const metadata: Metadata = { title: '문제 생성' };
export default async function GenerationPage() {
  const { isTest } = await requireAdmin('/operator/generation');
  return (
    <main className="container pt-11 pb-18">
      <h1 className="title-page">문제 생성</h1>
      <p className="text-reading mt-2">
        새 문제를 만들고, 검수를 통과한 초안을 문제 목록에 올려 보세요.
      </p>
      <GenerationPanel preview={isTest} />
    </main>
  );
}
