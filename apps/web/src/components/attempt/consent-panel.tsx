import {
  IconCpu,
  IconFilePlus,
  IconLock,
  IconMessages,
} from '@tabler/icons-react';
import type { FormAction } from '@/lib/form-action';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { ActionRow, Panel } from '../ui/layout';
import styles from './consent-panel.module.css';

const RECORDED = [
  { icon: IconMessages, text: '고객과 나눈 대화' },
  {
    icon: IconCpu,
    text: 'AI 도구에 보낸 지시와 답변, 도구가 실행한 명령',
  },
  { icon: IconFilePlus, text: '파일을 만들고 고친 내용' },
  { icon: IconLock, text: 'AI 도구의 로그인 정보는 저장하지 않습니다' },
];

interface ConsentPanelProps {
  /** recording은 필수 동의, improvement는 선택 동의다. */
  readonly action: FormAction;
  readonly onCancel: () => void;
}

export function ConsentPanel({ action, onCancel }: ConsentPanelProps) {
  return (
    <Panel className={styles.consent}>
      <form action={action}>
        <h2 className="title-section">응시 기록 안내</h2>
        <p className="text-reading">평가에 쓰기 위해 아래 활동을 기록합니다.</p>
        <ul className={styles.recorded}>
          {RECORDED.map(({ icon, text }) => (
            <li key={text}>
              <Icon icon={icon} size={17} />
              {text}
            </li>
          ))}
        </ul>
        <label className={styles.agreement}>
          <input type="checkbox" name="recording" required />
          <span>
            <strong>응시 기록에 동의합니다</strong>
            <small>필수. 동의해야 응시할 수 있습니다.</small>
          </span>
        </label>
        <label className={styles.agreement}>
          <input type="checkbox" name="improvement" />
          <span>
            <strong>문제 개선에 활용하는 데 동의합니다</strong>
            <small>선택. 동의하지 않아도 응시할 수 있습니다.</small>
          </span>
        </label>
        <ActionRow>
          <Button onClick={onCancel}>취소</Button>
          <Button type="submit" variant="primary">
            동의하고 계속하기
          </Button>
        </ActionRow>
      </form>
    </Panel>
  );
}
