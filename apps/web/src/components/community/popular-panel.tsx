import { IconChevronRight, IconMessageCircle } from '@tabler/icons-react';
import Link from 'next/link';
import { Icon } from '../ui/icon';
import { Panel } from '../ui/layout';
import styles from './community.module.css';
import type { PostSummary } from './post';

interface PopularPanelProps {
  readonly posts: readonly PostSummary[];
}

export function PopularPanel({ posts }: PopularPanelProps) {
  return (
    <Panel className={styles.popular}>
      <Link href="/community" className={styles.popularHeading}>
        <h2 className="title-panel">커뮤니티 인기글</h2>
        <Icon icon={IconChevronRight} />
      </Link>
      <ul>
        {posts.map((post) => (
          <li key={post.id}>
            <Link href={`/community/${post.id}`}>
              <span>{post.title}</span>
              <span className={styles.replyCount}>
                <Icon icon={IconMessageCircle} size={14} />
                <span className="visually-hidden">댓글</span>
                {post.replyCount}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
