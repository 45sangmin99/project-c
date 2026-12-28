import {
  IconBookmark,
  IconBookmarkFilled,
  IconLock,
} from '@tabler/icons-react';
import Link from 'next/link';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';
import type { PostSummary } from './post';

interface PostTableProps {
  readonly posts: readonly PostSummary[];
  readonly saved: readonly string[];
  readonly onSave: (id: string) => void;
}

const COLUMNS =
  'grid grid-cols-[6%_16%_minmax(0,1fr)_11%_10%_7%_7%] items-center text-center';

export function PostTable({ posts, saved, onSave }: PostTableProps) {
  return (
    <div className="border-y border-line">
      <div
        aria-hidden="true"
        className={joinClassNames(
          COLUMNS,
          'text-caption min-h-11 border-b border-line font-medium text-body max-md:hidden',
        )}
      >
        {['번호', '게시판', '제목', '글쓴이', '등록일', '추천', '스크랩'].map(
          (label) => (
            <span key={label}>{label}</span>
          ),
        )}
      </div>
      <ul className="divide-y divide-line-row">
        {posts.map((post) => {
          const isNotice = post.category === '공지사항';
          const isSaved = saved.includes(post.id);
          return (
            <li
              key={post.id}
              className={joinClassNames(
                COLUMNS,
                'text-cell relative min-h-[52px] max-md:grid-cols-[auto_auto_1fr_auto_auto] max-md:gap-x-2.5 max-md:gap-y-1 max-md:px-2 max-md:py-3 max-md:text-left',
                isNotice
                  ? 'bg-blue-selected hover:bg-blue-bg-hover'
                  : 'hover:bg-row-hover',
              )}
            >
              <span className="text-caption text-muted tabular-nums max-md:hidden">
                {isNotice ? (
                  <strong className="font-semibold text-blue-hover">
                    공지
                  </strong>
                ) : post.id.startsWith('draft-') ? (
                  'NEW'
                ) : (
                  post.id
                )}
              </span>
              <span className="text-caption truncate px-1 font-medium text-body max-md:row-start-2 max-md:max-w-[7rem] max-md:px-0 max-md:text-blue-hover">
                {post.company ?? post.category}
              </span>
              <Link
                href={`/community/${post.id}`}
                className="flex min-w-0 items-center gap-1.5 px-3 text-left text-[0.9375rem] font-medium text-ink after:absolute after:inset-0 hover:text-blue-hover max-md:col-span-4 max-md:row-start-1 max-md:px-0"
              >
                {post.company && (
                  <span className="text-caption shrink-0 rounded-control bg-soft px-1.5 py-0.5 font-medium text-muted max-md:hidden">
                    {post.category}
                  </span>
                )}
                {post.preview === null && (
                  <>
                    <Icon icon={IconLock} size={15} className="text-muted" />
                    <span className="visually-hidden">
                      숨은 조건이 포함된 글
                    </span>
                  </>
                )}
                <span title={post.title} className="truncate">
                  {post.title}
                </span>
                {post.replyCount > 0 && (
                  <span className="text-caption shrink-0 font-medium text-blue-hover">
                    <span className="visually-hidden">답글 </span>(
                    {post.replyCount})
                  </span>
                )}
              </Link>
              <span className="truncate px-1 max-md:row-start-2 max-md:max-w-20 max-md:px-0 max-md:text-[0.8125rem]">
                {post.author}
              </span>
              <span className="text-caption text-muted max-md:row-start-2">
                {post.postedAt}
              </span>
              <span className="tabular-nums max-md:row-start-2 max-md:text-[0.8125rem] max-md:text-muted">
                <span className="md:hidden">추천 </span>
                {post.likeCount}
              </span>
              <button
                type="button"
                aria-pressed={isSaved}
                aria-label={`${post.title} 스크랩`}
                onClick={() => onSave(post.id)}
                className="relative grid size-9 place-items-center justify-self-center rounded-control text-muted hover:text-blue-hover aria-pressed:text-blue-hover max-md:col-start-5 max-md:row-span-2 max-md:row-start-1"
              >
                <Icon
                  icon={isSaved ? IconBookmarkFilled : IconBookmark}
                  size={18}
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
