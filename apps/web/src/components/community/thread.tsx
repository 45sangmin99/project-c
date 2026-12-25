import { IconHeart, IconMessageCircle } from '@tabler/icons-react';
import Link from 'next/link';
import { Avatar } from '../ui/avatar';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import styles from './community.module.css';
import type { PostSummary } from './post';

interface ThreadProps {
  readonly post: PostSummary;
}

/** 줄 전체가 글로 가는 링크다. */
export function Thread({ post }: ThreadProps) {
  return (
    <Link href={`/community/${post.id}`} className={styles.thread}>
      <div className={styles.threadText}>
        <p className={styles.category}>{post.category}</p>
        <h3 className="title-sub">{post.title}</h3>
        <MetaLine>
          <span className={styles.author}>
            <Avatar name={post.author} size={23} />
            {post.author}
          </span>
          <span>{post.postedAt}</span>
        </MetaLine>
      </div>
      <div className={styles.counts}>
        <span>
          <Icon icon={IconHeart} size={16} />
          <span className="visually-hidden">좋아요</span>
          {post.likeCount}
        </span>
        <span>
          <Icon icon={IconMessageCircle} size={16} />
          <span className="visually-hidden">댓글</span>
          {post.replyCount}
        </span>
      </div>
    </Link>
  );
}
