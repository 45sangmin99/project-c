import { IconLock } from '@tabler/icons-react';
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
        'block border-b border-line-row px-[18px] py-[17px] max-md:px-3',
        isCurrent
          ? 'bg-blue-selected max-lg:bg-transparent'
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
        <span>답글 {post.replyCount}</span>
      </span>
      <strong
        className={joinClassNames(
          'mt-[3px] block text-[1rem] leading-[1.45] font-bold',
          isCurrent ? 'text-blue-hover max-lg:text-ink' : 'text-ink',
        )}
      >
        {post.title}
      </strong>
      <span className="text-cell mt-1 flex items-start gap-1.5">
        {post.preview ?? (
          <>
            <Icon icon={IconLock} size={15} className="mt-[3px]" />
            숨은 조건이 들어 있어 가렸습니다. 이 문제를 제출하면 열립니다.
          </>
        )}
      </span>
      <span className="mt-2 block">
        <MetaLine>
          <span>{post.author}</span>
          <span>{post.postedAt}</span>
          {post.problem && <span>{post.problem.title}</span>}
        </MetaLine>
      </span>
    </Link>
  );
}
