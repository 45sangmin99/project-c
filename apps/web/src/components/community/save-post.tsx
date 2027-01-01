import { IconBookmark, IconBookmarkFilled } from '@tabler/icons-react';
import { useGuestView } from '../account/guest-view';
import { Icon } from '../ui/icon';
import type { PostSummary } from './post';

export interface PostListProps {
  readonly posts: readonly PostSummary[];
  readonly saved: readonly string[];
  readonly onSave: (id: string) => void;
}

interface SavePostProps {
  readonly post: PostSummary;
  readonly isSaved: boolean;
  readonly onSave: (id: string) => void;
}

export function SavePost({ post, isSaved, onSave }: SavePostProps) {
  if (useGuestView()) return null;
  return (
    <button
      type="button"
      aria-pressed={isSaved}
      aria-label={`${post.title} 스크랩`}
      onClick={() => onSave(post.id)}
      className="relative grid size-9 place-items-center justify-self-center rounded-control text-muted hover:bg-(--accent-soft) hover:text-(--accent-ink) aria-pressed:text-(--accent-ink)"
    >
      <Icon icon={isSaved ? IconBookmarkFilled : IconBookmark} size={18} />
    </button>
  );
}
