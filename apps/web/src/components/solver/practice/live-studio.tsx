'use client';

import { useRef, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  Clock3,
  CodeXml,
  FilePlus2,
  FileText,
  Folder,
  LockKeyhole,
  Maximize2,
  Minimize2,
  Sparkles,
} from 'lucide-react';
import { BrandMark } from '../../ui/brand-mark';
import { AppIcon } from '../desktop-art';
import { NewFileRow } from '../file-tools';
import type { Windows } from '../mac-desktop/use-windows';
import shared from '../studio.module.css';
import { formatBytes } from './api';
import { StaffWindow } from './conversation';
import { FileTools } from './file-panes';
import type { WorkFiles } from './practice-orca';
import type { ProblemBrief } from './problem-panel';
import {
  defaultWidths,
  resizePanel,
  studioAssistant,
  type activeProvider,
  type Side,
} from './studio-session';
import type { PracticeLink } from './use-practice-link';
import styles from './live-studio.module.css';

interface StudioProps {
  readonly isExample: boolean;
  readonly problem: ProblemBrief;
  readonly link: PracticeLink;
  readonly work: WorkFiles;
  readonly windows: Windows;
  readonly provider: ReturnType<typeof activeProvider>;
  readonly clock: string;
  readonly limit: number;
  readonly ready: boolean;
  readonly disabled: boolean;
  readonly onExit: () => void;
  readonly onSubmit: () => void;
  readonly agent: ReactNode;
  readonly editor: ReactNode;
  readonly preview: ReactNode;
  readonly repository: ReactNode;
}

function Locked({ children }: { readonly children: ReactNode }) {
  return (
    <p className={styles.locked}>
      <LockKeyhole size={20} aria-hidden />
      {children}
    </p>
  );
}

function Problem({
  problem,
  work,
  ready,
}: Pick<StudioProps, 'problem' | 'work' | 'ready'>) {
  const { statement, shared: files } = work;
  return (
    <div className={styles.brief}>
      <h2>{problem.title}</h2>
      {ready ? (
        <Locked>문제를 시작하면 지문과 파일이 열립니다.</Locked>
      ) : (
        <>
          {problem.request && <p>{problem.request}</p>}
          {problem.sections?.map((section, index) => (
            <details key={index + section.title} open={index === 0}>
              <summary>{section.title}</summary>
              {section.intro && <p>{section.intro}</p>}
              {section.items.map((item, i) => (
                <p key={i}>{item}</p>
              ))}
            </details>
          ))}
          {statement && (
            <button
              className={styles.file}
              onClick={() => files.onOpen(statement)}
            >
              <FileText size={17} />
              {statement}
            </button>
          )}
          {!problem.request &&
            !problem.sections?.length &&
            (statement && work.draft.path === statement ? (
              <p>{work.draft.text}</p>
            ) : (
              <p role="status">
                {statement
                  ? '지문 파일을 열어 확인하세요.'
                  : '디렉터리에서 과제 자료를 확인하세요.'}
              </p>
            ))}
        </>
      )}
    </div>
  );
}

function Directory({
  work,
  link,
  limit,
}: Pick<StudioProps, 'work' | 'link' | 'limit'>) {
  const [creating, setCreating] = useState(false);
  const { shared: files, draft } = work;
  return (
    <>
      <div className={styles.directory}>
        <strong>작업 폴더</strong>
        <button onClick={() => setCreating(true)}>
          <FilePlus2 size={16} />새 파일
        </button>
      </div>
      {creating && (
        <NewFileRow
          {...files}
          variant="project"
          onCancel={() => setCreating(false)}
        />
      )}
      <div className={styles.list}>
        {files.files.map((file) => (
          <button
            key={file.name}
            className={styles.file}
            aria-pressed={draft.path === file.name}
            onClick={() => files.onOpen(file.name)}
          >
            <FileText size={16} />
            <span>{file.name}</span>
            <small>
              {file.modified ? '저장 전' : formatBytes(file.size ?? 0)}
            </small>
          </button>
        ))}
        {!files.files.length && <p>아직 작업 폴더에 파일이 없습니다.</p>}
      </div>
      <FileTools link={link} limit={limit} path={draft.path || undefined} />
    </>
  );
}

function usePanels() {
  const [widths, setWidths] = useState(defaultWidths);
  const [focus, setFocus] = useState(false);
  function grip(side: Side) {
    const value = widths[side];
    const direction = side === 'left' ? 1 : -1;
    function change(next: number) {
      setWidths((w) => resizePanel(w, side, next));
    }
    return (
      <div
        role="separator"
        tabIndex={0}
        aria-label={(side === 'left' ? '문제' : 'Slack') + ' 패널 너비'}
        aria-orientation="vertical"
        aria-valuenow={Math.round(value)}
        aria-valuemin={21}
        aria-valuemax={35}
        className={styles.grip}
        style={{ [side]: 'calc(' + value + '% - 6px)' }}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0) {
            e.currentTarget.setPointerCapture(e.pointerId);
            e.preventDefault();
          }
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const rect = e.currentTarget.parentElement?.getBoundingClientRect();
          if (rect?.width)
            change(
              (100 *
                (side === 'left'
                  ? e.clientX - rect.left
                  : rect.right - e.clientX)) /
                rect.width,
            );
        }}
        onDoubleClick={() => change(defaultWidths[side])}
        onKeyDown={(e) => {
          if (e.key === 'Home') change(21);
          else if (e.key === 'End') change(35);
          else if (e.key === 'Enter') change(defaultWidths[side]);
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
            change(value + direction * (e.key === 'ArrowLeft' ? -1 : 1));
          else return;
          e.preventDefault();
        }}
      />
    );
  }
  return { widths, focus, setFocus, grip };
}

export function LiveStudio({
  isExample,
  problem,
  link,
  work,
  windows,
  provider,
  clock,
  limit,
  ready,
  disabled,
  onExit,
  onSubmit,
  agent,
  editor,
  preview,
  repository,
}: StudioProps) {
  const [directory, setDirectory] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const { widths, focus, setFocus, grip } = usePanels();
  const ai = studioAssistant(provider);
  const tool = ready
    ? 'orca'
    : (windows.stack.findLast((app) => app !== 'slack' && app !== 'files') ??
      'orca');
  const pane = ready
    ? 'center'
    : windows.active === 'files'
      ? 'left'
      : windows.active === 'slack'
        ? 'right'
        : 'center';
  const showFiles = !ready && directory;
  const focused = focus && pane === 'center';
  const open = (app: Parameters<Windows['open']>[0]) => {
    if (menu.current) menu.current.open = false;
    windows.open(app);
  };
  const submitLabel = ready ? '문제 시작' : '제출하기';
  return (
    <main
      className={styles.root}
      data-live-studio=""
      data-stage={ready ? 'prepare' : 'work'}
    >
      <header className={styles.bar}>
        <button
          className={styles.logo}
          aria-label="작업 공간 나가기"
          onClick={onExit}
        >
          <BrandMark size={24} />
        </button>
        <h1 title={problem.title}>{problem.title}</h1>
        <span className={styles.mode}>
          {isExample ? '자유 연습 · 예시' : ready ? '로그인 준비' : '가상환경'}
        </span>
        <span
          className={styles.timer}
          role="timer"
          aria-label={ready ? '로그인 준비 남은 시간' : '풀이 남은 시간'}
        >
          <Clock3 size={16} />
          {clock}
        </span>
        {!ready && (
          <details
            className={styles.options}
            ref={menu}
            onKeyDown={(e) => {
              if (e.key === 'Escape') e.currentTarget.open = false;
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                e.currentTarget.open = false;
            }}
          >
            <summary>
              <Sparkles size={15} />
              Agent
              <ChevronDown size={14} />
            </summary>
            <div>
              <button onClick={() => open('orca')}>{ai?.label ?? 'AI'}</button>
              <button onClick={() => open('vsc')}>코드 편집기 · 터미널</button>
              <button
                onClick={() => {
                  setDirectory(true);
                  open('files');
                }}
              >
                디렉터리
              </button>
              <button onClick={() => open('slack')}>Slack</button>
            </div>
          </details>
        )}
        <button className={styles.leave} onClick={onExit}>
          나가기
        </button>
        <button
          className={styles.submit}
          onClick={onSubmit}
          disabled={disabled}
        >
          {submitLabel}
        </button>
      </header>
      {!ready && (
        <nav aria-label="작업 영역" className={styles.mobile}>
          <button aria-pressed={pane === 'left'} onClick={() => open('files')}>
            문제 · 파일
          </button>
          <button aria-pressed={pane === 'center'} onClick={() => open(tool)}>
            {ai?.name ?? 'AI'}
          </button>
          <button aria-pressed={pane === 'right'} onClick={() => open('slack')}>
            Slack
          </button>
        </nav>
      )}
      <div
        className={styles.panels}
        data-focus={focused}
        data-pane={pane}
        style={{
          gridTemplateColumns: focused
            ? 'minmax(0,1fr)'
            : widths.left + '% minmax(0,1fr) ' + widths.right + '%',
        }}
      >
        <section className={styles.left} aria-label="문제와 파일">
          <div className={styles.tabs}>
            <button
              aria-pressed={!showFiles}
              onClick={() => setDirectory(false)}
            >
              <FileText size={16} />
              문제 설명
            </button>
            <button
              aria-pressed={showFiles}
              disabled={ready}
              onClick={() => setDirectory(true)}
            >
              <Folder size={16} />
              디렉터리
            </button>
          </div>
          {showFiles ? (
            <Directory {...{ work, link, limit }} />
          ) : (
            <Problem {...{ problem, work, ready }} />
          )}
        </section>
        {grip('left')}
        <section className={styles.middle} aria-label={ai?.label ?? 'AI 선택'}>
          <header className={styles.tools}>
            <button aria-pressed={tool === 'orca'} onClick={() => open('orca')}>
              {ai ? (
                <AppIcon app={ai.icon} size={22} />
              ) : (
                <Sparkles size={18} />
              )}
              {ai?.label ?? 'AI 선택'}
            </button>
            {!ready && (
              <button
                aria-pressed={tool === 'vsc'}
                onClick={() => open('vsc')}
                title="코드 편집기와 터미널"
              >
                <CodeXml size={17} />
                코드{work.dirty && <span aria-label="저장 전">●</span>}
              </button>
            )}
            {tool === 'browser' && <span>미리보기</span>}
            {tool === 'github' && <span>저장소</span>}
            <button
              className={styles.expand}
              aria-label={focused ? '세 영역 보기' : '가운데 영역 확대'}
              onClick={() => setFocus(!focused)}
            >
              {focused ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </button>
          </header>
          <div
            hidden={tool !== 'orca'}
            className={styles.ai + ' ' + shared.studio}
            data-theme="dark"
          >
            {agent}
          </div>
          {!ready && windows.stack.includes('vsc') && (
            <div className={styles.code} hidden={tool !== 'vsc'}>
              {editor}
            </div>
          )}
          {(tool === 'browser' || tool === 'github') && (
            <div className={styles.output}>
              {tool === 'browser' ? preview : repository}
            </div>
          )}
        </section>
        {grip('right')}
        <section className={styles.right} aria-label="Slack 담당자 대화">
          {ready ? (
            <>
              <header>
                <AppIcon app="slack" size={22} />
                Slack
              </header>
              <Locked>문제를 시작하면 담당자에게 질문할 수 있습니다.</Locked>
            </>
          ) : (
            <StaffWindow
              inline
              link={link}
              staff={problem}
              statement={work.statement}
              openFile={work.shared.onOpen}
            />
          )}
        </section>
      </div>
    </main>
  );
}
