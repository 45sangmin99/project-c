import {
  IconArrowLeft,
  IconInfoCircle,
  IconSearch,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from './icon';
import styles from './layout.module.css';

export function Panel({ className, ...props }: ComponentProps<'section'>) {
  return (
    <section className={joinClassNames(styles.panel, className)} {...props} />
  );
}

interface ChildrenProps {
  readonly children: ReactNode;
}

/** 창과 양식의 오른쪽 아래에 두는 버튼 줄. 주된 일을 마지막에 둔다. */
export function ActionRow({ children }: ChildrenProps) {
  return <div className={styles.actions}>{children}</div>;
}

interface PanelHeadingProps {
  readonly title: string;
  readonly aside?: ReactNode;
}

export function PanelHeading({ title, aside }: PanelHeadingProps) {
  return (
    <div className={styles.heading}>
      <h2 className="title-section">{title}</h2>
      {aside}
    </div>
  );
}

/** 난이도, 직무, 시간처럼 짧은 정보를 세로선으로 나눠 한 줄에 적는다. */
export function MetaLine({ children }: ChildrenProps) {
  return <div className={styles.meta}>{children}</div>;
}

interface TagProps {
  readonly items: readonly string[];
}

export function Tag({ items }: TagProps) {
  return (
    <span className={styles.tag}>
      {items.map((text) => (
        <span key={text}>{text}</span>
      ))}
    </span>
  );
}

interface NoteProps extends ChildrenProps {
  readonly icon?: TablerIcon;
}

export function Note({ icon = IconInfoCircle, children }: NoteProps) {
  return (
    <div className={styles.note}>
      <Icon icon={icon} size={16} />
      <p>{children}</p>
    </div>
  );
}

export function HelperText({ children }: ChildrenProps) {
  return <p className={styles.helper}>{children}</p>;
}

interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <Icon icon={IconSearch} size={30} />
      <h2 className="title-sub">{title}</h2>
      <p>{description}</p>
      {action}
    </div>
  );
}

interface BackLinkProps {
  readonly href: string;
  /** “뒤로”가 아니라 돌아갈 곳의 이름 */
  readonly children: string;
}

export function BackLink({ href, children }: BackLinkProps) {
  return (
    <Link href={href} className={styles.back}>
      <Icon icon={IconArrowLeft} size={17} />
      {children}
    </Link>
  );
}
