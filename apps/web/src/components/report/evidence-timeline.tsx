import {
  IconAlertTriangle,
  IconCpu,
  IconFilePlus,
  IconMessageCircle,
  IconTerminal2,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { Icon } from '../ui/icon';
import { Panel, PanelHeading } from '../ui/layout';
import styles from './evidence-timeline.module.css';

export type RecordKind =
  'question' | 'instruction' | 'file-change' | 'command' | 'unrecorded';

export interface ActivityRecord {
  readonly id: string;
  /** 예: 14:08 */
  readonly time: string;
  readonly kind: RecordKind;
  readonly text: string;
}

const VIEWS: Readonly<
  Record<
    RecordKind,
    { readonly description: string; readonly icon: TablerIcon }
  >
> = {
  question: { description: '고객에게 질문', icon: IconMessageCircle },
  instruction: { description: 'AI 도구에 지시', icon: IconCpu },
  'file-change': { description: 'AI 도구가 파일을 수정', icon: IconFilePlus },
  command: { description: '명령 실행', icon: IconTerminal2 },
  unrecorded: {
    description:
      'AI 기록 없이 파일이 바뀌었습니다. 직접 고쳤을 수 있으며 점수에는 영향이 없습니다.',
    icon: IconAlertTriangle,
  },
};

/** 채점 근거에서 해당 기록으로 이동하는 주소 */
export function createRecordHref(recordId: string): string {
  return `#record-${recordId}`;
}

interface EvidenceTimelineProps {
  readonly records: readonly ActivityRecord[];
}

export function EvidenceTimeline({ records }: EvidenceTimelineProps) {
  return (
    <Panel>
      <PanelHeading title="행동 기록" />
      <ol className={styles.timeline}>
        {records.map((record) => {
          const { description, icon } = VIEWS[record.kind];
          return (
            <li
              key={record.id}
              id={`record-${record.id}`}
              className={styles[record.kind]}
            >
              <time>{record.time}</time>
              <span className={styles.icon}>
                <Icon icon={icon} size={16} />
              </span>
              <span>
                <strong>{record.text}</strong>
                <small>{description}</small>
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
