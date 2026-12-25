import { IconArrowLeft } from '@tabler/icons-react';
import Link from 'next/link';
import { Button } from '../ui/button';
import buttonStyles from '../ui/button.module.css';
import { Icon } from '../ui/icon';
import { MetaLine } from '../ui/layout';
import styles from './studio.module.css';
import { TimeLeft } from './time-left';

interface StudioToolbarProps {
  readonly title: string;
  readonly difficulty: string;
  readonly job: string;
  readonly mode: 'practice' | 'exam';
  readonly secondsLeft: number;
  /** 바로 제출하지 않고 SubmitDialog를 연다. */
  readonly onSubmit: () => void;
  readonly onLeave: () => void;
}

/** 기업 시험은 중간에 나갈 수 없으므로 나가기 버튼과 목록 링크를 두지 않는다. */
export function StudioToolbar({
  title,
  difficulty,
  job,
  mode,
  secondsLeft,
  onSubmit,
  onLeave,
}: StudioToolbarProps) {
  const isPractice = mode === 'practice';
  return (
    <div className={styles.toolbar}>
      {isPractice && (
        <Link
          href="/#problems"
          className={buttonStyles.iconButton}
          aria-label="문제 목록"
        >
          <Icon icon={IconArrowLeft} size={20} />
        </Link>
      )}
      <div className={styles.title}>
        <MetaLine>
          <span>{difficulty}</span>
          <span>{job}</span>
          <span>{isPractice ? '연습' : '기업 시험'}</span>
        </MetaLine>
        <h1 className="title-studio" title={title}>
          {title}
        </h1>
      </div>
      <div className={styles.toolbarActions}>
        <TimeLeft seconds={secondsLeft} />
        {isPractice && (
          <Button size="small" onClick={onLeave}>
            저장 후 나가기
          </Button>
        )}
        <Button size="small" variant="primary" onClick={onSubmit}>
          제출하기
        </Button>
      </div>
    </div>
  );
}
