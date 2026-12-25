import { sampleAccount } from '@/app/sample-account';
import { findSampleProblem } from '@/app/sample-problems';
import type { PostDetails } from '@/components/community/post';
import { PostView } from '@/components/community/post-view';

interface SamplePostProps {
  readonly post: PostDetails;
}

/** 예시 계정이 그 문제를 어디까지 풀었는지 붙여 글을 보여 준다. */
export function SamplePost({ post }: SamplePostProps) {
  const problem = post.problem && findSampleProblem(post.problem.id);
  return (
    <PostView
      key={post.id}
      post={post}
      attemptState={problem?.state ?? null}
      viewerName={sampleAccount.name}
    />
  );
}
