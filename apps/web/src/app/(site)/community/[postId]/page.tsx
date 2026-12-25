import { notFound } from 'next/navigation';
import { samplePosts } from '@/app/sample-posts';
import { SamplePost } from '../sample-post';

export default async function PostPage({
  params,
}: PageProps<'/community/[postId]'>) {
  const { postId } = await params;
  const post = samplePosts.find(({ id }) => id === postId);
  if (!post) {
    notFound();
  }
  return <SamplePost post={post} />;
}
