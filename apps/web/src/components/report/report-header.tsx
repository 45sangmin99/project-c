import { IconInfoCircle } from '@tabler/icons-react';
import { joinClassNames } from '@/lib/class-names';
import { Icon } from '../ui/icon';
import { MetaLine, Tag } from '../ui/layout';
import styles from './report.module.css';

interface ReportHeaderProps {
  readonly title: string;
  readonly details?: readonly string[];
  /** 문제나 과제, 사용한 도구와 모델 */
  readonly tags: readonly string[];
}

export function ReportHeader({ title, details, tags }: ReportHeaderProps) {
  return (
    <header className={joinClassNames(styles.header, details && styles.ruled)}>
      <div>
        <h1 className="title-page">{title}</h1>
        {details && (
          <MetaLine>
            {details.map((detail) => (
              <span key={detail}>{detail}</span>
            ))}
          </MetaLine>
        )}
      </div>
      <Tag items={tags} />
    </header>
  );
}

interface ReportFooterProps {
  readonly rubricVersion: number;
}

/** 리포트를 읽을 때 알아야 할 한계와 채점 기준 버전을 적는다. */
export function ReportFooter({ rubricVersion }: ReportFooterProps) {
  return (
    <footer className={styles.footer}>
      <span>
        <Icon icon={IconInfoCircle} size={15} />
        다른 기기에서 AI를 썼는지는 확인할 수 없습니다.
      </span>
      <span>채점 기준 버전 {rubricVersion}</span>
    </footer>
  );
}
