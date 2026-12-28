import type { Metadata } from 'next';
import { sampleAccount } from '@/app/sample-account';
import { samplePosts } from '@/app/sample-posts';
import { sampleProblems } from '@/app/sample-problems';
import { CommunityFrame } from '@/components/community/community-frame';

export const metadata: Metadata = { title: '커뮤니티' };

/** 글을 바꿔도 목록의 필터와 스크롤이 남도록 목록을 레이아웃에 둔다. */
export default function CommunityLayout({
  children,
}: LayoutProps<'/community'>) {
  const submittedProblemIds = sampleProblems
    .filter(({ state }) => state === 'completed')
    .map(({ id }) => id);
  return (
    <main className="sphinx-page container pt-12 pb-16 max-md:pt-8">
      <CommunityFrame
        posts={samplePosts.map(
          ({ paragraphs: _paragraphs, replies: _replies, ...summary }) =>
            summary,
        )}
        viewerName={sampleAccount.name}
        problems={sampleProblems.map(({ id, title, state }) => ({
          id,
          title,
          state,
        }))}
        submittedProblemIds={submittedProblemIds}
      >
        {children}
      </CommunityFrame>
    </main>
  );
}
