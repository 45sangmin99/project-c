import { useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FilePlus2,
  Folder,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  X,
} from 'lucide-react';
import { WindowPane } from './mac-desktop/window-pane';
import type { SidebarState } from './mac-desktop/app-frame';
import { AppIcon } from './desktop-art';
import { NewFileRow, type FileActions } from './file-tools';
import { ProjectItem, entrySize } from './project-item';
import { projectEntries, type ProjectEntry } from './project-tree';
import type { WorkFile } from './solver';

const TOOL =
  'finder-tool grid size-icon-button shrink-0 place-items-center rounded-panel text-body enabled:hover:bg-blue-bg disabled:opacity-30 aria-pressed:bg-blue-bg aria-pressed:text-blue-hover aria-expanded:bg-blue-bg aria-expanded:text-blue-hover';
const GROUP = 'flex shrink-0 items-center';
const SHORTCUT =
  'yl-rail-item label-button flex min-h-control-sm items-center gap-2 px-2 text-left';

export function ProjectFiles({
  files,
  onCreate,
  onOpen,
  onEditor,
  editable,
  sidebarOpen,
  closeDrawer,
  fileTools,
  validatePath,
}: FileActions &
  SidebarState & {
    readonly onEditor: () => void;
    readonly fileTools?: (path?: string) => ReactNode;
    readonly editable: WorkFile[];
  }) {
  const [history, setHistory] = useState(['']);
  const [position, setPosition] = useState(0);
  const [isList, setList] = useState(true);
  const [isAdding, setAdding] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [selection, setSelection] = useState('');
  const directory = history[position];
  const roots = projectEntries(files, editable, '', '');
  const entries =
    !directory && !search
      ? roots
      : projectEntries(files, editable, directory, search ?? '');
  const selected = entries.find((entry) => entry.path === selection);
  const parts = directory ? directory.split('/') : [];
  const title = parts.at(-1) ?? '프로젝트';

  function move(index: number) {
    setPosition(index);
    setAdding(false);
    setSearch(null);
    setSelection('');
  }

  function visit(path: string) {
    closeDrawer();
    if (directory === path) {
      move(position);
      return;
    }
    setHistory([...history.slice(0, position + 1), path]);
    move(position + 1);
  }

  function open(entry: ProjectEntry) {
    if (entry.kind === 'folder') {
      visit(entry.path);
    } else {
      setSelection(entry.path);
      onOpen(entry.path);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) {
      return;
    }
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      setAdding(false);
      setSearch('');
    } else if (event.key === 'Escape') {
      setSelection('');
      setSearch(null);
      setAdding(false);
    } else if (command && event.key === 'ArrowUp' && directory) {
      event.preventDefault();
      visit(parts.slice(0, -1).join('/'));
    }
  }

  function navigateItems(event: KeyboardEvent<HTMLDivElement>) {
    if (!event.key.startsWith('Arrow') || event.metaKey || event.ctrlKey) {
      return;
    }
    const buttons = event.currentTarget.querySelectorAll('button');
    const index = Array.from(buttons).findIndex(
      (button) => button === event.target,
    );
    if (index < 0) {
      return;
    }
    const columns = isList
      ? 1
      : Array.from(buttons).filter(
          (button) => button.offsetTop === buttons[0].offsetTop,
        ).length;
    const distance =
      event.key === 'ArrowDown' || event.key === 'ArrowUp' ? columns : 1;
    const next =
      index +
      (event.key === 'ArrowUp' || event.key === 'ArrowLeft'
        ? -distance
        : distance);
    event.preventDefault();
    if (buttons[next]) {
      buttons[next].focus();
      setSelection(entries[next].path);
    }
  }

  return (
    <WindowPane
      sidebarOpen={sidebarOpen}
      onKeyDown={onKeyDown}
      sidebarLabel="프로젝트 사이드바"
      sidebar={
        <>
          <strong className="text-caption px-2 py-1">즐겨찾기</strong>
          <button
            className={SHORTCUT}
            aria-current={!directory ? 'location' : undefined}
            onClick={() => visit('')}
          >
            <Folder size={16} />
            프로젝트
          </button>
          {roots
            .filter((entry) => entry.kind === 'folder')
            .map((entry) => (
              <button
                key={entry.path}
                className={SHORTCUT}
                aria-current={parts[0] === entry.path ? 'location' : undefined}
                onClick={() => visit(entry.path)}
              >
                <Folder size={16} />
                <span className="truncate">{entry.name}</span>
              </button>
            ))}
        </>
      }
    >
      <div className="finder flex min-h-0 flex-1 flex-col select-none">
        <div className="finder-toolbar flex shrink-0 items-center gap-2 px-2">
          <div className={GROUP}>
            <button
              className={TOOL}
              title="뒤로"
              aria-label="뒤로"
              disabled={!position}
              onClick={() => move(position - 1)}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              className={TOOL}
              title="앞으로"
              aria-label="앞으로"
              disabled={position === history.length - 1}
              onClick={() => move(position + 1)}
            >
              <ChevronRight size={20} />
            </button>
          </div>
          <h2
            className="finder-name min-w-0 flex-1 truncate font-semibold"
            title={title}
          >
            {title}
          </h2>
          <div className={GROUP}>
            <button
              className={TOOL}
              title="아이콘 보기"
              aria-label="아이콘 보기"
              aria-pressed={!isList}
              onClick={() => setList(false)}
            >
              <LayoutGrid size={18} />
            </button>
            <button
              className={TOOL}
              title="목록 보기"
              aria-label="목록 보기"
              aria-pressed={isList}
              onClick={() => setList(true)}
            >
              <List size={18} />
            </button>
          </div>
          <div className={GROUP}>
            <button
              className={TOOL}
              title="새 파일"
              aria-label="새 파일"
              aria-pressed={isAdding}
              onClick={() => {
                setSearch(null);
                setAdding(!isAdding);
              }}
            >
              <FilePlus2 size={18} />
            </button>
            <button
              className={TOOL}
              title="VS Code로 열기"
              aria-label="VS Code로 열기"
              onClick={() =>
                selected?.kind === 'file' ? onOpen(selected.path) : onEditor()
              }
            >
              <AppIcon app="vsc" size={20} />
            </button>
          </div>
          <button
            className={TOOL}
            title="검색"
            aria-label="검색"
            aria-expanded={search !== null}
            onClick={() => {
              setAdding(false);
              setSearch(search === null ? '' : null);
              setSelection('');
            }}
          >
            <Search size={18} />
          </button>
        </div>
        {search !== null && (
          <label className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2 text-muted">
            <Search size={16} />
            <input
              type="search"
              aria-label="파일 및 폴더 검색"
              placeholder={title + '에서 검색'}
              autoFocus
              value={search}
              className="min-w-0 flex-1 border-0 bg-transparent text-cell text-ink focus:outline-none"
              onChange={(event) => {
                setSearch(event.target.value);
                setSelection('');
              }}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.nativeEvent.isComposing &&
                  entries.length === 1
                ) {
                  open(entries[0]);
                }
              }}
            />
            <button aria-label="검색 닫기" onClick={() => setSearch(null)}>
              <X size={16} />
            </button>
          </label>
        )}
        {isAdding && (
          <NewFileRow
            files={files}
            directory={directory}
            variant="project"
            validatePath={validatePath}
            onCreate={(name) => {
              setSelection(name);
              onCreate(name);
            }}
            onCancel={() => setAdding(false)}
          />
        )}
        <div
          key={position}
          role="group"
          aria-label="프로젝트 항목"
          className="min-h-0 flex-1 overflow-auto"
          onClick={(event) => {
            if (
              event.target instanceof Element &&
              !event.target.closest('button')
            ) {
              setSelection('');
            }
          }}
          onKeyDown={navigateItems}
        >
          {isList && (
            <div className="finder-columns sticky top-0 z-1 text-caption flex shrink-0 items-center gap-2 px-4 py-1 font-medium text-muted">
              <span className="flex-1">이름</span>
              <span className="w-22 text-right">크기</span>
              <span className="finder-kind ml-4 w-20">종류</span>
            </div>
          )}
          {entries.length > 0 ? (
            <div
              className={
                isList ? 'px-2 pb-2' : 'finder-icons grid gap-y-3 px-2 py-3'
              }
            >
              {entries.map((entry) => (
                <ProjectItem
                  key={entry.path}
                  entry={entry}
                  isList={isList}
                  isSelected={selection === entry.path}
                  onSelect={() => setSelection(entry.path)}
                  onOpen={() => open(entry)}
                />
              ))}
            </div>
          ) : (
            <div className="text-cell grid min-h-full content-center justify-items-center gap-2 px-3 text-muted">
              <FolderOpen size={36} strokeWidth={1.3} />
              {search?.trim() ? '검색 결과가 없습니다.' : '항목이 없습니다.'}
            </div>
          )}
        </div>
        {fileTools?.(selected?.kind === 'file' ? selected.path : undefined)}
        <div className="finder-path text-caption flex min-h-8 shrink-0 items-center gap-3 border-t border-line px-3 text-muted">
          <nav
            aria-label="폴더 경로"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]"
          >
            <button
              className="flex shrink-0 items-center gap-1.5 hover:text-ink"
              onClick={() => visit('')}
            >
              <AppIcon app="files" size={16} />
              프로젝트
            </button>
            {parts.map((part, index) => (
              <button
                className="flex shrink-0 items-center gap-1.5 hover:text-ink"
                key={index}
                onClick={() => visit(parts.slice(0, index + 1).join('/'))}
              >
                <ChevronRight size={16} />
                <AppIcon app="files" size={16} />
                {part}
              </button>
            ))}
          </nav>
          <span className="shrink-0" role="status">
            {selected
              ? (selected.kind === 'folder'
                  ? '폴더'
                  : selected.readOnly
                    ? '읽기 전용'
                    : '작업 파일') +
                ' · ' +
                entrySize(selected)
              : entries.length + '개 항목'}
          </span>
        </div>
      </div>
    </WindowPane>
  );
}
