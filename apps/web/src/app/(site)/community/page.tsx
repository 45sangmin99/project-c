import { samplePosts } from '@/app/sample-posts';
import { EmptyState } from '@/components/ui/layout';
import { SamplePost } from './sample-post';

/** 글을 고르지 않았으면 가장 최근 글을 보여 준다. */
export default function CommunityPage() {
  const [latestPost] = samplePosts;
  return latestPost ? (
    <SamplePost post={latestPost} />
  ) : (
    <EmptyState title="아직 글이 없어요" description="첫 글을 남겨 보세요." />
  );
}
