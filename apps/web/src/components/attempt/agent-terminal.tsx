'use client';

import { IconCpu, IconPlayerPlay, IconTerminal2 } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import styles from './editor.module.css';

type PanelTab = 'agent' | 'terminal' | 'preview';

interface AgentTerminalProps {
  readonly agentName: string;
  readonly isSignedIn: boolean;
  /** 제출한 뒤에는 AI 도구를 쓸 수 없다. */
  readonly isAgentDisabled?: boolean;
  readonly onSignIn: () => void;
  readonly agent: ReactNode;
  readonly terminal: ReactNode;
  readonly preview: ReactNode;
}

/** 틀과 로그인 안내만 맡는다. AI 도구의 화면은 그대로 보여 준다. */
export function AgentTerminal({
  agentName,
  isSignedIn,
  isAgentDisabled = false,
  onSignIn,
  agent,
  terminal,
  preview,
}: AgentTerminalProps) {
  const [selectedTab, setSelectedTab] = useState<PanelTab>('agent');
  const tab =
    isAgentDisabled && selectedTab === 'agent' ? 'terminal' : selectedTab;
  const contents: Readonly<Record<PanelTab, ReactNode>> = {
    agent,
    terminal,
    preview,
  };

  return (
    <section className={styles.panel} aria-label="AI 도구와 터미널">
      <div className={styles.panelTabs} role="group" aria-label="패널">
        <button
          type="button"
          aria-pressed={tab === 'agent'}
          disabled={isAgentDisabled}
          onClick={() => setSelectedTab('agent')}
        >
          <Icon icon={IconCpu} size={15} />
          {agentName}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'terminal'}
          onClick={() => setSelectedTab('terminal')}
        >
          <Icon icon={IconTerminal2} size={16} />
          터미널
        </button>
        <button
          type="button"
          aria-pressed={tab === 'preview'}
          onClick={() => setSelectedTab('preview')}
        >
          <Icon icon={IconPlayerPlay} size={14} />
          미리보기
        </button>
      </div>
      {tab === 'agent' && !isSignedIn ? (
        <div className={styles.signIn}>
          <p>
            {agentName}에 로그인해 주세요
            <small>
              로그인 정보는 저장하지 않습니다. 작업 공간을 다시 켜면 다시
              로그인해야 합니다.
            </small>
          </p>
          <Button size="small" onClick={onSignIn}>
            로그인하기
          </Button>
        </div>
      ) : (
        <div className={styles.output}>{contents[tab]}</div>
      )}
    </section>
  );
}
