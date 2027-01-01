import {
  IconLock,
  IconMessageCircle,
  IconThumbUp,
  IconFileText,
} from '@tabler/icons-react';
import Link from 'next/link';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';
import { SavePost, type PostListProps } from './save-post';

const AVATAR_COLORS = [
  'bg-blue-selected text-blue-hover',
  'bg-(--accent-soft) text-(--accent-ink)',
  'bg-blue-bg-hover text-blue',
  'bg-(--sand) text-(--accent-ink)',
];

export function StoryFeed({ posts, saved, onSave }: PostListProps) {
  return (
    <ul className="grid gap-4 max-md:gap-3">
      {posts.map((post) => {
        const initial = Array.from(post.author.trim())[0] ?? '?';
        const avatar =
          AVATAR_COLORS[initial.charCodeAt(0) % AVATAR_COLORS.length];
        return (
          <li key={post.id} className="min-w-0">
            <article className="group relative rounded-panel border border-line bg-surface px-6 py-5 shadow-(--panel-shadow) transition-colors hover:border-control-border-hover max-md:p-4">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className={joinClassNames(
                    'grid size-9 shrink-0 place-items-center rounded-full font-bold',
                    avatar,
                  )}
                >
                  {initial.toUpperCase()}
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <strong className="truncate text-[0.9375rem] font-semibold">
                    {post.author}
                  </strong>
                  <span className="text-caption text-muted">
                    · {post.postedAt}
                  </span>
                  {post.company && (
                    <span className="text-caption truncate rounded-small bg-soft px-2 py-0.5 font-medium text-body">
                      {post.company}
                    </span>
                  )}
                </div>
                <div className="relative z-10 -mr-1.5 shrink-0">
                  <SavePost
                    post={post}
                    isSaved={saved.includes(post.id)}
                    onSave={onSave}
                  />
                </div>
              </div>
              <h3 className="mt-4 text-[1.1875rem] leading-snug font-bold tracking-[-0.025em] break-words max-md:text-[1.0625rem]">
                <Link
                  href={`/community/${post.id}`}
                  className="after:absolute after:inset-0 after:rounded-panel hover:text-(--accent-ink)"
                >
                  {post.title}
                </Link>
              </h3>
              {post.preview === null ? (
                <p className="mt-2 flex items-center gap-1.5 text-[0.875rem] text-muted">
                  <Icon icon={IconLock} size={16} /> 문제를 제출하면 숨은 조건이
                  포함된 글을 볼 수 있어요.
                </p>
              ) : (
                <p className="mt-1.5 line-clamp-2 text-[0.9375rem] leading-relaxed break-words text-body">
                  {post.preview}
                </p>
              )}
              <div className="text-caption mt-5 flex items-center gap-3 text-muted">
                <span
                  className={joinClassNames(
                    'shrink-0 font-semibold',
                    post.category === '질문'
                      ? 'text-(--accent-ink)'
                      : 'text-pass-ink',
                  )}
                >
                  {post.category}
                </span>
                {post.problem && (
                  <span className="flex min-w-0 items-center gap-1">
                    <Icon icon={IconFileText} size={15} className="shrink-0" />
                    <span className="truncate">{post.problem.title}</span>
                  </span>
                )}
                <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums">
                  <Icon icon={IconThumbUp} size={17} />
                  <span className="visually-hidden">추천 </span>
                  {post.likeCount}
                </span>
                <span className="flex shrink-0 items-center gap-1 tabular-nums">
                  <Icon icon={IconMessageCircle} size={17} />
                  <span className="visually-hidden">답글 </span>
                  {post.replyCount}
                </span>
              </div>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
