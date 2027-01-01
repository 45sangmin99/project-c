'use client';

import { IconPencil } from '@tabler/icons-react';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { ProblemSummary } from '../problems/problem';
import { useGuestView } from '../account/guest-view';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink, EmptyState } from '../ui/layout';
import { ALL_POSTS, findCompany, type BoardFilter } from './board';
import { CommunityBoard } from './community-board';
import type { PostDetails, PostSummary } from './post';
import { PostEditor } from './post-editor';
import { PostView } from './post-view';

interface CommunityFrameProps {
  readonly viewerName: string;
  readonly problems: readonly Pick<ProblemSummary, 'id' | 'title' | 'state'>[];
  /** 최근 글이 맨 앞에 온다. */
  readonly posts: readonly PostSummary[];
  readonly submittedProblemIds: readonly string[];
  /** 고른 글 */
  readonly children: ReactNode;
}

/** 글을 읽거나 쓰는 동안에도 게시판 필터와 즐겨찾기를 유지한다. */
export function CommunityFrame({
  posts,
  viewerName,
  problems,
  submittedProblemIds,
  children,
}: CommunityFrameProps) {
  const guest = useGuestView();
  const { postId } = useParams<{ postId?: string }>();
  const router = useRouter();
  const hasSelected = postId !== undefined;
  const isWriting = postId === 'new';
  const [filter, setFilter] = useState<BoardFilter>(ALL_POSTS);
  const [drafts, setDrafts] = useState<readonly PostDetails[]>([]);
  const draft = drafts.find(({ id }) => id === postId);
  const related = problems.find(({ id }) => id === draft?.problem?.id);

  function publish(post: PostDetails): void {
    setDrafts([post, ...drafts]);
    // 글쓰기에서 기업을 바꿔도 목록으로 돌아가면 방금 올린 글이 보인다.
    setFilter({ ...ALL_POSTS, section: post.company ?? '전체글' });
    router.replace(`/community/${post.id}`);
  }

  function content(): ReactNode {
    if (isWriting) {
      if (guest) return null;
      return (
        <PostEditor
          initialCompany={findCompany(filter.section)}
          viewerName={viewerName}
          id={`draft-${drafts.length + 1}`}
          problems={problems}
          onPublish={publish}
        />
      );
    }
    if (draft) {
      return (
        <PostView
          key={draft.id}
          post={draft}
          viewerName={viewerName}
          attemptState={related?.state ?? null}
        />
      );
    }
    if (postId?.startsWith('draft-')) {
      return (
        <EmptyState
          title="임시 글을 찾을 수 없어요"
          description="직접 쓴 글은 커뮤니티를 떠나거나 새로고침하면 사라져요."
          action={<ButtonLink href="/community">목록으로</ButtonLink>}
        />
      );
    }
    return children;
  }
  return (
    <>
      <h1 className="visually-hidden">커뮤니티</h1>
      <div hidden={hasSelected}>
        <CommunityBoard
          filter={filter}
          onFilter={setFilter}
          posts={[...drafts, ...posts]}
          viewerName={viewerName}
          submittedProblemIds={submittedProblemIds}
        />
      </div>
      {hasSelected && (
        <div className="mx-auto max-w-[860px]">
          <div className="mb-6 flex items-center justify-between">
            <BackLink href="/community">커뮤니티 목록</BackLink>
            {!guest && !isWriting && (
              <ButtonLink href="/community/new" variant="primary">
                <Icon icon={IconPencil} size={18} />
                글쓰기
              </ButtonLink>
            )}
          </div>
          <div className="rounded-panel border border-line px-10 py-11 md:bg-surface md:shadow-(--panel-shadow) max-md:border-none max-md:p-0">
            {content()}
          </div>
        </div>
      )}
    </>
  );
}
