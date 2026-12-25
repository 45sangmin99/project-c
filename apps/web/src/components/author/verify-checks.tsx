import { IconCircleCheck, IconCircleX } from '@tabler/icons-react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { ActionRow, HelperText, Panel, PanelHeading } from '../ui/layout';
import styles from './verify-checks.module.css';

export interface VerifyCheck {
  readonly id: string;
  /** 실제로 일어난 일. 예: 오답 예시가 통과함 */
  readonly result: string;
  readonly hasPassed: boolean;
  readonly description?: string;
}

interface VerifyChecksProps {
  readonly checks: readonly VerifyCheck[];
  readonly onRetry: (checkId: string) => void;
  readonly onRequestPublish: () => void;
}

export function VerifyChecks({
  checks,
  onRetry,
  onRequestPublish,
}: VerifyChecksProps) {
  const canPublish = checks.every((check) => check.hasPassed);
  return (
    <Panel>
      <PanelHeading title="공개 전 확인" />
      <ul className={styles.checks}>
        {checks.map((check) => (
          <li
            key={check.id}
            className={check.hasPassed ? styles.passed : styles.failed}
          >
            <Icon
              icon={check.hasPassed ? IconCircleCheck : IconCircleX}
              size={19}
            />
            <span>
              <strong>{check.result}</strong>
              {check.description && <small>{check.description}</small>}
            </span>
            {!check.hasPassed && (
              <Button size="small" onClick={() => onRetry(check.id)}>
                다시 확인
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ActionRow>
        {!canPublish && (
          <div className={styles.reason}>
            <HelperText>모두 통과해야 공개를 신청할 수 있습니다.</HelperText>
          </div>
        )}
        <Button
          variant="primary"
          disabled={!canPublish}
          onClick={onRequestPublish}
        >
          공개 신청
        </Button>
      </ActionRow>
    </Panel>
  );
}
