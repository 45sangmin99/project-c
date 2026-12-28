import {
  IconArrowsMaximize,
  IconChecks,
  IconFileCode,
  IconFileText,
  IconInfoCircle,
  IconPlayerPlay,
  IconPlus,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { IconButton } from '../ui/button';
import { Icon } from '../ui/icon';
import styles from './editor.module.css';

interface StudioEditorProps {
  readonly paths: readonly string[];
  readonly currentPath: string;
  readonly isSaved: boolean;
  readonly onSelect: (path: string) => void;
  readonly onCreate: () => void;
  readonly onExpand: () => void;
  readonly onRun: () => void;
  /** 편집기 본문. 브라우저 IDE를 넣는다. */
  readonly children: ReactNode;
  /** 아래쪽 패널. AgentTerminal을 넣는다. */
  readonly panel: ReactNode;
}

export function StudioEditor({
  paths,
  currentPath,
  isSaved,
  onSelect,
  onCreate,
  onExpand,
  onRun,
  children,
  panel,
}: StudioEditorProps) {
  return (
    <section className={styles.editor} aria-label="편집기">
      <div className={styles.fileBar}>
        <div className={styles.files} role="group" aria-label="열린 파일">
          {paths.map((path) => (
            <button
              key={path}
              type="button"
              aria-pressed={path === currentPath}
              onClick={() => onSelect(path)}
            >
              <Icon
                icon={path.endsWith('.md') ? IconFileText : IconFileCode}
                size={15}
              />
              {path.split('/').at(-1)}
            </button>
          ))}
        </div>
        <IconButton
          label="새 파일"
          isCompact
          className={styles.tool}
          onClick={onCreate}
        >
          <Icon icon={IconPlus} />
        </IconButton>
        <IconButton
          label="편집기 확대"
          isCompact
          className={styles.tool}
          onClick={onExpand}
        >
          <Icon icon={IconArrowsMaximize} size={16} />
        </IconButton>
      </div>
      <div className={styles.pathBar}>
        {currentPath}
        <button type="button" className={styles.run} onClick={onRun}>
          <Icon icon={IconPlayerPlay} size={13} />앱 실행
        </button>
      </div>
      <div className={styles.content}>{children}</div>
      {panel}
      <div className={styles.statusBar}>
        <span>
          <Icon icon={IconChecks} size={14} />
          {isSaved ? '자동 저장됨' : '저장하는 중'}
        </span>
        <span>
          <Icon icon={IconInfoCircle} size={14} />
          AI 대화와 파일 변경을 기록하고 있습니다
        </span>
      </div>
    </section>
  );
}
