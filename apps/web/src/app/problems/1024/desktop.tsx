'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, CloudCheck, CloudOff, Columns2, Timer } from 'lucide-react';
import { APPS, ALL_APPS, FolderIcon, SYMBOLS } from './icons';
import { Dock } from './dock';
import { Settings } from './settings';
import { Slack } from './slack';
import type { AssistantId } from './icons';
import { AppWindow, useDesktop } from './windows';
import type { WindowState } from './preferences';
import { Finder, Viewer } from './resources';
import { Brief } from './brief';
import { Conversation } from './conversation';
import { Browser, Editor, Notes } from './worktools';
import { useWork } from './work-session';
import type { Work } from './session';
import type { Scenario } from './scenario';
import { Panel } from './panel';
import type { PanelName } from './panel';
import styles from './desktop.module.css';

const LIMIT = 120 * 60;
const MENUS = ['AI 백준', '파일', '윈도우', '도움말'];
function formatTime(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
}

type DesktopProps = { scenario: Scenario };
export function Desktop({ scenario }: DesktopProps) {
  const desktop = useDesktop();
  const { open, stack, active, patch, arrange } = desktop;
  const router = useRouter();
  const { work, setWork, isReady, canSave, persist } = useWork();
  const [menu, setMenu] = useState('');
  const { preferred } = desktop.preferences;
  const [attachments, setAttachments] = useState<
    Partial<Record<AssistantId, string | null>>
  >({});
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [remaining, setRemaining] = useState(LIMIT);
  const [startedAt, setStartedAt] = useState(0);

  useEffect(() => {
    setStartedAt(Date.now());
  }, []);
  const isRunning =
    isReady &&
    startedAt > 0 &&
    !work.submitted &&
    panel !== 'questions' &&
    panel !== 'expired' &&
    panel !== 'paused';
  useEffect(() => {
    if (!isRunning) {
      return;
    }
    function tick() {
      const seconds = Math.max(
        0,
        LIMIT - work.elapsed - Math.floor((Date.now() - startedAt) / 1000),
      );
      setRemaining(seconds);
      if (!seconds) {
        setWork((previous) => ({ ...previous, elapsed: LIMIT }));
        setPanel('expired');
      }
    }
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [isRunning, startedAt, work.elapsed, setWork]);

  useEffect(() => {
    if (!isReady || !canSave || work.submitted) {
      return;
    }
    function saveDraft() {
      const elapsed = Math.min(
        LIMIT,
        work.elapsed +
          (isRunning ? Math.floor((Date.now() - startedAt) / 1000) : 0),
      );
      persist({ ...work, elapsed });
    }
    saveDraft();
    window.addEventListener('pagehide', saveDraft);
    document.addEventListener('visibilitychange', saveDraft);
    return () => {
      window.removeEventListener('pagehide', saveDraft);
      document.removeEventListener('visibilitychange', saveDraft);
    };
  }, [work, startedAt, isReady, isRunning, canSave, persist]);

  function submit() {
    const submission = { ...work, submitted: true };
    setWork(submission);
    persist(submission);
    setPanel(null);
    router.push('/problems/1024/analysis');
  }

  function change(changes: Partial<Work>) {
    setWork((previous) => ({ ...previous, ...changes }));
  }
  function showPanel(next: PanelName | null) {
    if (next === 'questions' || next === 'paused') {
      change({ elapsed: LIMIT - remaining });
    }
    if (panel === 'questions' || panel === 'paused') {
      setStartedAt(Date.now());
    }
    setPanel(next);
  }
  function openFolder(isWork: boolean) {
    open('files', { isWorkFolder: isWork });
  }
  function openFile(filename: string) {
    open('sheet', { file: filename });
  }
  function attachFile(filename: string, id: AssistantId) {
    if (
      !work.submitted &&
      scenario.resources.some((entry) => entry.file === filename)
    ) {
      setAttachments((current) => ({ ...current, [id]: filename }));
      open(id);
    }
  }
  function renderApp(win: WindowState) {
    const { id } = win;
    const shared = { work, onChange: change, onOpen: open };
    switch (id) {
      case 'brief':
        return (
          <Brief
            onFiles={() => openFolder(false)}
            onFile={openFile}
            onOpen={(app) =>
              app === 'chat' ? open(app, { isDirect: true }) : open(app)
            }
          />
        );
      case 'files':
        return (
          <Finder
            resources={scenario.resources}
            work={work}
            onFile={openFile}
            onOpen={open}
            isWorkFolder={win.isWorkFolder ?? false}
            onFolder={openFolder}
          />
        );
      case 'sheet': {
        const resource =
          scenario.resources.find((entry) => entry.file === win.file) ??
          scenario.resources[0];
        return (
          <Viewer
            key={resource.file}
            resource={resource}
            onFile={openFile}
            preferred={preferred}
            isReadOnly={work.submitted}
            onAttach={attachFile}
          />
        );
      }
      case 'settings':
        return <Settings desktop={desktop} />;
      case 'chat':
        return (
          <Slack
            work={work}
            onChange={change}
            isDirect={win.isDirect ?? true}
            onDirect={(isDirect) => open('chat', { isDirect })}
            onOpen={(app) => (app === 'files' ? openFolder(false) : open(app))}
          />
        );
      case 'agent':
      case 'claude':
        return (
          <Conversation
            {...shared}
            channel={id}
            scenario={scenario}
            attachment={attachments[id] ?? null}
            onAttach={(filename) =>
              setAttachments((current) => ({ ...current, [id]: filename }))
            }
          />
        );
      case 'browser':
        return <Browser {...shared} preferred={preferred} />;
      case 'code':
        return <Editor {...shared} />;
      case 'notes':
        return <Notes {...shared} />;
      default:
        throw new Error('지원하지 않는 앱 ' + (id satisfies never));
    }
  }

  function renderMenu(name: string) {
    if (name === 'AI 백준') {
      return (
        <>
          <button onClick={() => open('brief')}>업무 요청서 보기</button>
          <button onClick={() => open('settings')}>작업 환경 설정…</button>
          <button onClick={() => showPanel('help')}>사용 방법</button>
          <hr />
          <button onClick={() => showPanel('exit')}>저장 후 나가기</button>
        </>
      );
    }
    if (name === '윈도우') {
      return (
        <>
          <button onClick={arrange}>나란히 배치</button>
          <button onClick={desktop.reset}>기본 배치로 복원</button>
          <button
            disabled={!active}
            onClick={() => {
              if (active) {
                patch(active, { isHidden: true });
              }
            }}
          >
            최소화
          </button>
          <hr />
          {stack.map((win) => (
            <button key={win.id} onClick={() => open(win.id)}>
              {active === win.id && <Check size={14} />}
              {APPS[win.id]}
            </button>
          ))}
        </>
      );
    }
    if (name === '도움말') {
      return (
        <>
          <button onClick={() => showPanel('help')}>작업 환경 사용 방법</button>
          <button onClick={() => showPanel('criteria')}>
            제출 및 평가 안내
          </button>
        </>
      );
    }
    return ALL_APPS.map((id) => {
      const Icon = SYMBOLS[id];
      return (
        <button key={id} onClick={() => open(id)}>
          <Icon size={15} />
          {APPS[id]} 열기
        </button>
      );
    });
  }

  return (
    <main
      className={styles.desktop}
      aria-label="게임 어뷰징 조사 도구 작업 환경"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setMenu('');
        }
      }}
    >
      {menu && (
        <div className={styles.dismiss} onPointerDown={() => setMenu('')} />
      )}
      <header className={styles.menuBar}>
        {MENUS.map((name) => (
          <div className={styles.menu} key={name}>
            <button
              aria-expanded={menu === name}
              onClick={() => setMenu(menu === name ? '' : name)}
              onPointerEnter={() => {
                if (menu) {
                  setMenu(name);
                }
              }}
            >
              {name === 'AI 백준' && <span className={styles.logo} />}
              {name}
            </button>
            {menu === name && (
              <div className={styles.drop} onClick={() => setMenu('')}>
                {renderMenu(name)}
              </div>
            )}
          </div>
        ))}
        <div className={styles.status} onPointerEnter={() => setMenu('')}>
          <button
            title="창 나란히 배치"
            aria-label="창 나란히 배치"
            onClick={arrange}
          >
            <Columns2 size={17} />
          </button>
          <button
            title={
              canSave
                ? '이 브라우저에 자동 저장됨'
                : '저장 공간을 확인해 주세요'
            }
            onClick={() => showPanel('help')}
          >
            {canSave ? (
              <CloudCheck size={18} />
            ) : (
              <>
                <CloudOff size={18} />
                저장 실패
              </>
            )}
          </button>
          <button
            className={styles.time}
            disabled={work.submitted}
            title="남은 시간, 일시 정지"
            onClick={() => showPanel('paused')}
          >
            <Timer size={16} />
            {formatTime(
              work.submitted ? Math.max(0, LIMIT - work.elapsed) : remaining,
            )}
          </button>
          <button className={styles.exit} onClick={() => showPanel('exit')}>
            저장 후 나가기
          </button>
          <button
            className={styles.submit}
            onClick={() =>
              work.submitted
                ? router.push('/problems/1024/analysis')
                : showPanel('submit')
            }
          >
            {work.submitted ? '결과 보기' : '제출하기'}
          </button>
        </div>
      </header>
      <div className={styles.stage} ref={desktop.stageRef}>
        <div className={styles.shortcuts}>
          <button onClick={() => openFolder(false)}>
            <FolderIcon />
            제공 자료
          </button>
          <button onClick={() => openFolder(true)}>
            <FolderIcon />내 작업물
          </button>
        </div>
        {ALL_APPS.map((id) => {
          const win = stack.find((entry) => entry.id === id);
          return (
            win && (
              <AppWindow key={id} desktop={desktop} win={win}>
                {renderApp(win)}
              </AppWindow>
            )
          );
        })}
      </div>
      <Dock desktop={desktop} onAttach={attachFile} />
      {panel && (
        <Panel
          panel={panel}
          preferred={preferred}
          work={work}
          canSave={canSave}
          onPanel={showPanel}
          onOpen={open}
          onChange={change}
          onSubmit={submit}
        />
      )}
    </main>
  );
}
