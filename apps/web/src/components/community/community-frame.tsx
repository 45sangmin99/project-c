'use client';

import { IconPencil } from '@tabler/icons-react';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Button, ButtonLink } from '../ui/button';
import { Field, Select } from '../ui/fields';
import { Icon } from '../ui/icon';
import { BackLink, EmptyState } from '../ui/layout';
import { Tabs } from '../ui/tabs';
import type { PostCategory, PostSummary } from './post';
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
  /** 최근 글이 맨 앞에 온다. */
  readonly posts: readonly PostSummary[];
  readonly submittedProblemIds: readonly string[];
  /** 고른 글 */
  readonly children: ReactNode;
}

/** 넓은 화면에서는 목록과 글을 나란히, 좁은 화면에서는 하나씩 보여 준다. */
export function CommunityFrame({
  posts,
  submittedProblemIds,
  children,
}: CommunityFrameProps) {
  const { postId } = useParams<{ postId?: string }>();
  const hasSelected = postId !== undefined;
  return (
    <>
      <div
        className={joinClassNames(
          'flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 pb-6',
          hasSelected && 'max-lg:hidden',
        )}
      >
        <div>
          <h1 className="title-page">커뮤니티</h1>
          <p className="mt-[5px]">
            같은 문제를 푼 사람들의 질문과 풀이를 읽습니다.
          </p>
        </div>
        <ButtonLink href="/community/new" variant="primary">
          <Icon icon={IconPencil} size={17} />
          글쓰기
        </ButtonLink>
      </div>
      <div
        className={joinClassNames(
          'grid grid-cols-[416px_minmax(0,1fr)] border-t border-line max-lg:grid-cols-1',
          hasSelected && 'max-lg:border-t-0',
        )}
      >
        <section
          aria-label="글 목록"
          className={joinClassNames(
            'border-e border-line max-lg:border-e-0',
            hasSelected && 'max-lg:hidden',
          )}
        >
          <PostList
            posts={posts}
            submittedProblemIds={submittedProblemIds}
            currentId={postId ?? posts[0]?.id}
          />
        </section>
        <div
          className={joinClassNames(
            'min-w-0 ps-12 pt-[30px] max-lg:ps-0 max-lg:pt-0',
            !hasSelected && 'max-lg:hidden',
          )}
        >
          <div className="mb-6 hidden max-lg:block">
            <BackLink href="/community">커뮤니티</BackLink>
          </div>
          {children}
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
      <div className="px-[18px] max-md:px-3">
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
      <div className="border-b border-line-row px-[18px] py-3.5 max-md:px-3">
        <Field label="어떤 문제의 글을 볼까요?">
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
        <ul>
          {visiblePosts.map((post) => (
            <li key={post.id}>
              <Thread post={post} isCurrent={post.id === currentId} />
            </li>
          ))}
        </ul>
      )}
      {visiblePosts.length < matches.length && (
        <div className="px-[18px] py-4 max-md:px-3">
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
