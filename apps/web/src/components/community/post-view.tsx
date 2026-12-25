import { IconBook2, IconChevronRight, IconHeart } from '@tabler/icons-react';
import Link from 'next/link';
import type { FormAction } from '@/lib/form-action';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { TextArea } from '../ui/fields';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import styles from './community.module.css';
import type { PostReply, PostSummary } from './post';

interface PostViewProps {
  readonly post: PostSummary;
  readonly body: string;
  readonly replies: readonly PostReply[];
  readonly isLiked: boolean;
  readonly onLike: (isLiked: boolean) => void;
  /** text를 보낸다. */
  readonly replyAction: FormAction;
}

export function PostView({
  post,
  body,
  replies,
  isLiked,
  onLike,
  replyAction,
}: PostViewProps) {
  return (
    <article>
      <header className={styles.postHeader}>
        <p className={styles.category}>{post.category}</p>
        <h1 className="title-page">{post.title}</h1>
        <MetaLine>
          <span className={styles.author}>
            <Avatar name={post.author} />
            {post.author}
          </span>
          <span>{post.postedAt}</span>
        </MetaLine>
      </header>
      {post.problem && (
        <Link href={`/problems/${post.problem.id}`} className={styles.problem}>
          <Icon icon={IconBook2} size={17} />
          {post.problem.title}
          <Icon icon={IconChevronRight} size={16} />
        </Link>
      )}
      <p className={`text-post ${styles.body}`}>{body}</p>
      <Button
        className={styles.like}
        aria-pressed={isLiked}
        onClick={() => onLike(!isLiked)}
      >
        <Icon icon={IconHeart} size={17} />
        좋아요 {post.likeCount}
      </Button>
      <section className={styles.replies}>
        <h2 className="title-sub">댓글 {post.replyCount}</h2>
        <ul>
          {replies.map((reply) => (
            <li key={reply.id}>
              <MetaLine>
                <span className={styles.author}>
                  <Avatar name={reply.author} size={25} />
                  {reply.author}
                </span>
                <span>{reply.postedAt}</span>
              </MetaLine>
              <p>{reply.text}</p>
            </li>
          ))}
        </ul>
        <form action={replyAction}>
          <TextArea
            name="text"
            rows={3}
            maxLength={1000}
            aria-label="댓글"
            placeholder="댓글을 작성하세요"
            required
          />
          <Button type="submit" variant="primary">
            댓글 등록
          </Button>
        </form>
      </section>
    </article>
  );
}
