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
        주제로 문제를 만들고 임시 저장함에서 검수 결과를 확인하세요.
      </p>
      <GenerationPanel preview={isTest} />
    </main>
  );
}
