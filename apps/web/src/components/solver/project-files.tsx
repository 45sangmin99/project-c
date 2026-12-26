import { useState, type KeyboardEvent } from 'react';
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
import { AppIcon } from './desktop-art';
import { NewFileRow, type FileActions } from './file-tools';
import { ProjectItem, entrySize } from './project-item';
import { projectEntries, type ProjectEntry } from './project-tree';
import type { WorkFile } from './solver';

const TOOL =
  'grid size-7 shrink-0 place-items-center rounded-full enabled:hover:bg-(--hover) disabled:opacity-30 aria-pressed:bg-(--edge) @max-[440px]:size-6';
const GROUP =
  'relative z-2 flex shrink-0 items-center gap-1 rounded-full border border-(--edge) bg-(--paper) p-0.5 shadow-[0_1px_4px_#00000008] @max-[440px]:gap-0';
const SHORTCUT =
  'flex h-8 w-full items-center gap-2 rounded-[8px] px-2 text-left hover:bg-[#818a991a] aria-[current=location]:bg-[#818a9930] aria-[current=location]:font-medium';

export function ProjectFiles({
  files,
  onCreate,
  onOpen,
  onEditor,
  editable,
}: FileActions & {
  readonly onEditor: () => void;
  readonly editable: WorkFile[];
}) {
  const [history, setHistory] = useState(['']);
  const [position, setPosition] = useState(0);
  const [isList, setList] = useState(false);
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
    <div className="flex min-h-0 flex-1 select-none" onKeyDown={onKeyDown}>
      <aside className="flex w-[clamp(144px,18cqw,196px)] shrink-0 flex-col border-r border-(--edge) pt-[52px] @max-[600px]:hidden">
        <nav
          aria-label="프로젝트 사이드바"
          className="min-h-0 flex-1 overflow-auto px-2.5 pb-3"
        >
          <p className="mb-1 px-2 text-[11px] font-semibold text-(--finder-sub)">
            즐겨찾기
          </p>
          <button
            className={SHORTCUT}
            aria-current={!directory ? 'location' : undefined}
            onClick={() => visit('')}
          >
            <Folder size={17} className="text-(--finder-blue)" />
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
                <Folder size={17} className="text-(--finder-blue)" />
                <span className="truncate">{entry.name}</span>
              </button>
            ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col bg-(--popup)">
        <div className="flex h-[52px] shrink-0 items-center gap-3 px-2.5 text-(--text) @max-[600px]:pl-[72px] @max-[500px]:gap-1 @max-[440px]:pr-1.5">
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
            className="min-w-0 flex-1 truncate text-[15px] font-bold text-(--text) @max-[440px]:mx-1 @max-[440px]:text-[13px]"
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
              <LayoutGrid size={17} />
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
              <FilePlus2 size={17} />
            </button>
            <button
              className={TOOL}
              title="VS Code로 열기"
              aria-label="VS Code로 열기"
              onClick={() =>
                selected?.kind === 'file' ? onOpen(selected.path) : onEditor()
              }
            >
              <AppIcon app="vsc" size={21} />
            </button>
          </div>
          <button
            className={
              GROUP +
              ' justify-center size-[34px] hover:bg-(--hover) @max-[440px]:size-[30px]'
            }
            title="검색"
            aria-label="검색"
            aria-expanded={search !== null}
            onClick={() => {
              setAdding(false);
              setSearch(search === null ? '' : null);
              setSelection('');
            }}
          >
            <Search size={17} />
          </button>
        </div>
        {search !== null && (
          <label className="flex shrink-0 items-center gap-2 border-b border-(--edge) px-4 py-2.5 text-(--finder-sub)">
            <Search size={15} />
            <input
              type="search"
              aria-label="파일 및 폴더 검색"
              placeholder={title + '에서 검색'}
              autoFocus
              value={search}
              className="min-w-0 flex-1 border-0 bg-transparent text-[13px] text-(--text) focus:outline-none"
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
              <X size={15} />
            </button>
          </label>
        )}
        {isAdding && (
          <NewFileRow
            files={files}
            directory={directory}
            variant="project"
            onCreate={(name) => {
              setSelection(name);
              onCreate(name);
            }}
            onCancel={() => setAdding(false)}
          />
        )}
        {isList && (
          <div className="flex shrink-0 items-center gap-2 border-b border-(--edge) px-5 py-1 text-[11px] font-medium text-(--finder-sub)">
            <span className="flex-1">이름</span>
            <span>크기</span>
            <span className="ml-4 w-20 @max-[440px]:hidden">종류</span>
          </div>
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
          {entries.length > 0 ? (
            <div
              className={
                isList
                  ? 'px-2 py-1'
                  : 'grid grid-cols-[repeat(auto-fill,minmax(106px,1fr))] gap-y-4 px-4 py-3 @max-[440px]:grid-cols-[repeat(auto-fill,minmax(95px,1fr))] @max-[440px]:px-2'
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
            <div className="grid h-full content-center justify-items-center gap-2 text-(--finder-sub)">
              <FolderOpen size={36} strokeWidth={1.3} />
              {search?.trim() ? '검색 결과가 없습니다.' : '항목이 없습니다.'}
            </div>
          )}
        </div>
        <div className="flex h-8 shrink-0 items-center gap-3 border-t border-(--edge) bg-(--pale) px-3 text-[11.5px] text-(--finder-sub)">
          <nav
            aria-label="폴더 경로"
            className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]"
          >
            <button
              className="flex shrink-0 items-center gap-1.5 hover:text-(--text)"
              onClick={() => visit('')}
            >
              <AppIcon app="files" size={16} />
              프로젝트
            </button>
            {parts.map((part, index) => (
              <button
                className="flex shrink-0 items-center gap-1.5 hover:text-(--text)"
                key={index}
                onClick={() => visit(parts.slice(0, index + 1).join('/'))}
              >
                <ChevronRight size={12} />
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
    </div>
  );
}
