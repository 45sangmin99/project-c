import type { Metadata } from 'next';
import { MyProblems } from '@/components/author/my-problems';
import { EmptyState } from '@/components/ui/layout';
import { findMyProblems } from '@/lib/server/authored-problems';
import { requireLogin } from '@/lib/server/require-login';

export const metadata: Metadata = { title: '문제 출제' };

export default async function AuthorPage() {
  const user = await requireLogin('/author');
  return (
    <main className="personal-page">
      {user ? (
        <MyProblems initialProblems={await findMyProblems()} />
      ) : (
        <EmptyState
          title="로그인을 켜지 않은 서버예요"
          description="출제한 문제는 계정에 저장하므로, 로그인을 켠 서버에서만 출제할 수 있습니다."
        />
      )}
    </main>
  );
}
