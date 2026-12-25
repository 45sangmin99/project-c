import styles from './avatar.module.css';

interface AvatarProps {
  readonly name: string;
  readonly size?: number;
}

/** 이름의 첫 글자로 사람을 나타낸다. 옆에 이름이나 직함을 함께 쓴다. */
export function Avatar({ name, size = 28 }: AvatarProps) {
  const [initial = ''] = name;
  return (
    <span
      className={styles.avatar}
      style={{ '--size': `${size}px` }}
      aria-hidden="true"
    >
      {initial.toUpperCase()}
    </span>
  );
}
