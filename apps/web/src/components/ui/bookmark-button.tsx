import { IconBookmark } from '@tabler/icons-react';
import styles from './bookmark-button.module.css';
import { Icon } from './icon';

interface BookmarkButtonProps {
  readonly problemTitle: string;
  readonly isBookmarked: boolean;
  readonly onChange: (isBookmarked: boolean) => void;
}

export function BookmarkButton({
  problemTitle,
  isBookmarked,
  onChange,
}: BookmarkButtonProps) {
  return (
    <button
      type="button"
      className={styles.bookmark}
      aria-label={`${problemTitle} 북마크`}
      aria-pressed={isBookmarked}
      onClick={() => onChange(!isBookmarked)}
    >
      <Icon icon={IconBookmark} size={19} />
    </button>
  );
}
