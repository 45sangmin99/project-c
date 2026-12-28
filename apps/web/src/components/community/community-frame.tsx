'use client';

import { IconPencil } from '@tabler/icons-react';
import { useParams, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import type { ProblemSummary } from '../problems/problem';
import { Button, ButtonLink } from '../ui/button';
import { Field, Select } from '../ui/fields';
import { Icon } from '../ui/icon';
import { BackLink, EmptyState } from '../ui/layout';
import { Tabs } from '../ui/tabs';
import type { PostCategory, PostDetails, PostSummary } from './post';
import { PostEditor } from './post-editor';
import { PostView } from './post-view';
import { Thread } from './thread';

const PAGE_SIZE = 5;

const CATEGORY_OPTIONS = [
  { value: 'all', label: '전체' },
  { value: '질문', label: '질문' },
  { value: '풀이 공유', label: '풀이 공유' },
] as const satisfies readonly {
  readonly value: PostCategory | 'all';
  readonly label: string;
}[];

type CategoryFilter = (typeof CATEGORY_OPTIONS)[number]['value'];

const ALL_PROBLEMS = 'all';
const SUBMITTED_PROBLEMS = 'submitted';

interface CommunityFrameProps {
  readonly viewerName: string;
  readonly problems: readonly Pick<ProblemSummary, 'id' | 'title' | 'state'>[];
  /** 최근 글이 맨 앞에 온다. */
  readonly posts: readonly PostSummary[];
  readonly submittedProblemIds: readonly string[];
  /** 고른 글 */
  readonly children: ReactNode;
}

/** 넓은 화면에서는 목록과 글을 나란히, 좁은 화면에서는 하나씩 보여 준다. */
export function CommunityFrame({
  posts,
  viewerName,
  problems,
  submittedProblemIds,
  children,
}: CommunityFrameProps) {
  const { postId } = useParams<{ postId?: string }>();
  const router = useRouter();
  const hasSelected = postId !== undefined;
  const isWriting = postId === 'new';
  const [drafts, setDrafts] = useState<readonly PostDetails[]>([]);
  const draft = drafts.find(({ id }) => id === postId);
  const related = problems.find(({ id }) => id === draft?.problem?.id);

  function publish(post: PostDetails): void {
    setDrafts([post, ...drafts]);
    router.replace(`/community/${post.id}`);
  }

  function content(): ReactNode {
    if (isWriting) {
      return (
        <PostEditor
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
      <div
        className={joinClassNames(
          'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 pb-8 max-md:pb-6',
          hasSelected && 'max-lg:hidden',
        )}
      >
        <h1 className="sphinx-title">
          <span className="home-highlight">커뮤니티</span>
        </h1>
        <p className="text-base col-start-1 text-pretty max-md:col-span-full max-md:text-[0.9375rem]">
          궁금한 점을 묻고, 같은 문제를 푼 사람들의 풀이를 살펴보세요.
        </p>
        {!isWriting && (
          <ButtonLink
            href="/community/new"
            className="col-start-2 row-start-1 md:row-[1/span_2]"
            variant="primary"
          >
            <Icon icon={IconPencil} size={18} />
            글쓰기
          </ButtonLink>
        )}
      </div>
      <div className="grid grid-cols-[minmax(320px,33%)_minmax(0,1fr)] gap-10 max-lg:grid-cols-1">
        <section
          aria-label="글 목록"
          className={joinClassNames('min-w-0', hasSelected && 'max-lg:hidden')}
        >
          <PostList
            key={drafts.length}
            posts={[...drafts, ...posts]}
            submittedProblemIds={submittedProblemIds}
            currentId={postId ?? posts[0]?.id}
          />
        </section>
        <div
          className={joinClassNames(
            'min-w-0 self-start rounded-panel border border-line bg-(--paper) p-10 max-lg:border-none max-lg:bg-transparent max-lg:p-0',
            !hasSelected && 'max-lg:hidden',
          )}
        >
          <div className="mb-6 hidden max-lg:block">
            <BackLink href="/community">커뮤니티</BackLink>
          </div>
          {content()}
        </div>
      </div>
    </>
  );
}

interface PostListProps {
  readonly posts: readonly PostSummary[];
  readonly submittedProblemIds: readonly string[];
  readonly currentId: string | undefined;
}

function PostList({ posts, submittedProblemIds, currentId }: PostListProps) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [problemFilter, setProblemFilter] = useState(ALL_PROBLEMS);
  const [pageCount, setPageCount] = useState(1);

  const problems = new Map(
    posts.flatMap(({ problem }) =>
      problem ? [[problem.id, problem.title]] : [],
    ),
  );
  const matches = posts.filter(
    (post) =>
      (category === 'all' || post.category === category) &&
      matchesProblem(post, problemFilter, submittedProblemIds),
  );
  const visiblePosts = matches.slice(0, pageCount * PAGE_SIZE);

  return (
    <>
      <div className="pb-4">
        <Tabs
          label="글 종류"
          options={CATEGORY_OPTIONS}
          value={category}
          onChange={(value) => {
            setCategory(value);
            setPageCount(1);
          }}
        />
      </div>
      <div className="mb-4">
        <Field label="관련 문제">
          <Select
            value={problemFilter}
            onChange={(event) => {
              setProblemFilter(event.target.value);
              setPageCount(1);
            }}
          >
            <option value={ALL_PROBLEMS}>모든 문제</option>
            <option value={SUBMITTED_PROBLEMS}>내가 제출한 문제</option>
            {[...problems].map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {matches.length === 0 ? (
        <EmptyState
          title="조건에 맞는 글이 없어요"
          description="다른 종류나 문제를 골라 보세요."
        />
      ) : (
        <ul className="grid gap-2">
          {visiblePosts.map((post) => (
            <li key={post.id}>
              <Thread post={post} isCurrent={post.id === currentId} />
            </li>
          ))}
        </ul>
      )}
      {visiblePosts.length < matches.length && (
        <div className="flex justify-center py-5">
          <Button size="small" onClick={() => setPageCount(pageCount + 1)}>
            이전 글 더 보기
          </Button>
        </div>
      )}
    </>
  );
}

function matchesProblem(
  post: PostSummary,
  filter: string,
  submittedProblemIds: readonly string[],
): boolean {
  if (filter === ALL_PROBLEMS) {
    return true;
  }
  if (!post.problem) {
    return false;
  }
  return filter === SUBMITTED_PROBLEMS
    ? submittedProblemIds.includes(post.problem.id)
    : post.problem.id === filter;
}
