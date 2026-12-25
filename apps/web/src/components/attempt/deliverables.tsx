import {
  IconFileCode,
  IconFileText,
  IconListCheck,
  IconPlayerPlay,
  IconRotate,
  IconTable,
  IconTerminal2,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { Icon } from '../ui/icon';
import styles from './deliverables.module.css';

export type Deliverable =
  | 'source-code'
  | 'app'
  | 'tests'
  | 'documents'
  | 'report'
  | 'spreadsheet'
  | 'automation'
  | 'work-log';

const VIEWS: Readonly<
  Record<Deliverable, { readonly label: string; readonly icon: TablerIcon }>
> = {
  'source-code': { label: '소스코드', icon: IconFileCode },
  app: { label: '실행 가능한 앱', icon: IconPlayerPlay },
  tests: { label: '테스트 코드', icon: IconListCheck },
  documents: { label: '관련 문서', icon: IconFileText },
  report: { label: '보고서', icon: IconFileText },
  spreadsheet: { label: '표', icon: IconTable },
  automation: { label: '자동화 결과물', icon: IconRotate },
  'work-log': { label: '작업 기록', icon: IconTerminal2 },
};

interface DeliverablesProps {
  readonly items: readonly Deliverable[];
}

export function Deliverables({ items }: DeliverablesProps) {
  return (
    <ul className={styles.list}>
      {items.map((deliverable) => (
        <li key={deliverable}>
          <Icon icon={VIEWS[deliverable].icon} size={17} />
          {VIEWS[deliverable].label}
        </li>
      ))}
    </ul>
  );
}
