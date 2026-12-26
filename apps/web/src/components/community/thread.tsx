import { IconLock, IconMessageCircle } from '@tabler/icons-react';
import Link from 'next/link';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import type { PostSummary } from './post';

interface ThreadProps {
  readonly post: PostSummary;
  readonly isCurrent?: boolean;
}

/** 줄 전체가 글로 가는 링크다. 좁은 화면에서는 옆에 글이 없으므로 고른 글을 표시하지 않는다. */
export function Thread({ post, isCurrent = false }: ThreadProps) {
  return (
    <Link
      href={`/community/${post.id}`}
      aria-current={isCurrent ? 'page' : undefined}
      className={joinClassNames(
        'block rounded-panel px-5 py-[18px] max-lg:border-b max-lg:border-line max-lg:rounded-none max-lg:px-0',
        isCurrent
          ? 'bg-(--accent-soft) max-lg:bg-transparent max-lg:hover:bg-row-hover'
          : 'hover:bg-row-hover',
      )}
    >
      <span className="text-caption flex justify-between gap-3">
        <span
          className={joinClassNames(
            'font-semibold',
            post.category === '질문' && 'text-blue-hover',
          )}
        >
          {post.category}
        </span>
        <span className="inline-flex items-center gap-1 text-muted tabular-nums">
          <Icon icon={IconMessageCircle} size={16} />
          <span className="visually-hidden">답글</span>
          {post.replyCount}
        </span>
      </span>
      <strong className="title-sub mt-1.5 block text-ink">{post.title}</strong>
      <span className="text-cell mt-1.5 flex items-start gap-1.5 leading-[1.65]">
        {post.preview ?? (
          <>
            <Icon icon={IconLock} size={15} className="mt-[3px]" />
            숨은 조건이 들어 있어 가렸습니다. 이 문제를 제출하면 열립니다.
          </>
        )}
      </span>
      <span className="mt-3 block">
        <MetaLine>
          <span>{post.author}</span>
          <span>{post.postedAt}</span>
          {post.problem && <span>{post.problem.title}</span>}
        </MetaLine>
      </span>
    </Link>
  );
}
