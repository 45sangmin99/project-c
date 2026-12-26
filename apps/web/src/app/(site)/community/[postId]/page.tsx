import { notFound } from 'next/navigation';
import { samplePosts } from '@/app/sample-posts';
import { SamplePost } from '../sample-post';

export default async function PostPage({
  params,
}: PageProps<'/community/[postId]'>) {
  const { postId } = await params;
  // 작성 화면과 이 탭에서 쓴 예시 글은 목록과 상태를 공유하는 CommunityFrame에서 그린다.
  if (postId === 'new' || /^draft-\d+$/.test(postId)) {
    return null;
  }
  const post = samplePosts.find(({ id }) => id === postId);
  if (!post) {
    notFound();
  }
  return <SamplePost post={post} />;
}
