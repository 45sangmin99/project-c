import type { Metadata } from 'next';
import { sampleAccount } from '@/app/sample-account';
import { samplePosts } from '@/app/sample-posts';
import { sampleProblems } from '@/app/sample-problems';
import { CommunityFrame } from '@/components/community/community-frame';

export const metadata: Metadata = { title: '커뮤니티' };

/** 글과 목록을 오가도 필터와 작성한 글이 남도록 게시판을 레이아웃에 둔다. */
export default function CommunityLayout({
  children,
}: LayoutProps<'/community'>) {
  const submittedProblemIds = sampleProblems
    .filter(({ state }) => state === 'completed')
    .map(({ id }) => id);
  return (
    <main className="personal-page container pt-10 pb-18 max-md:pt-8">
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
