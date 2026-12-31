import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconFileDiff,
  IconFileText,
  IconGitBranch,
  IconGitMerge,
  IconLayoutColumns,
  IconLayoutRows,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
  IconMessageCirclePlus,
  IconPlus,
  IconTerminal2,
  IconWorld,
  IconX,
} from '@tabler/icons-react';
import { type DragEvent, useEffect, useRef, useState } from 'react';
import {
  titleOf,
  TreeContext,
  useConversation,
  useSession,
  useWork,
} from './ade-context';
import { AssistantIcon } from './assistant-icon';
import { IconButton } from './buttons';
import { FileIcon } from './file-icon';
import { ChangeView } from './change-view';
import { parseChangeKey, parseFileKey } from './file-key';
import { FileView } from './file-view';
import { MergeView } from './merge-view';
import { Unread } from './header';
import { treeName } from './git-state';
import { joinClasses } from './join-classes';
import {
  activeTab,
  type Direction,
  type Pane,
  problemTab,
  type Tab,
  tabKey,
  type Zone,
} from './layout';
import { MenuButton, type MenuEntry } from './menu-button';
import { isDirty } from './open-files';
import { previewId } from './preview-state';
import { PreviewView } from './preview-view';
import { ProblemView } from './problem-view';
import { SessionState, statusNames } from './session-state';
import { SessionView } from './session-view';
import { TerminalView } from './terminal-view';

const EDGE = 0.25;
const TABS_HEIGHT = 42;
const zones: Readonly<Record<Zone, string>> = {
  center: 'inset-0',
  left: 'inset-y-0 left-0 w-1/2',
  right: 'inset-y-0 right-0 w-1/2',
  top: 'inset-x-0 top-0 h-1/2',
  bottom: 'inset-x-0 bottom-0 h-1/2',
};

interface PaneViewProps {
  readonly pane: Pane;
  readonly isFocused: boolean;
  readonly isAlone: boolean;
  readonly isZoomed: boolean;
  readonly canSplit: Readonly<Record<Direction, boolean>>;
  readonly dragged: string | null;
  readonly onDrag: (key: string | null) => void;
  readonly unfoldLeft?: () => void;
  readonly unfoldRight?: () => void;
}

export function PaneView({
  pane,
  isFocused,
  isAlone,
  isZoomed,
  canSplit,
  dragged,
  onDrag,
  unfoldLeft,
  unfoldRight,
}: PaneViewProps) {
  const { dispatch, ask, treeOf } = useWork();
  const { unread } = useConversation();
  const [zone, setZone] = useState<Zone | null>(null);
  const openers = useOpeners(pane.id);
  const tab = activeTab(pane);

  /* 탭을 가장자리에 놓으면 나뉘고, 가운데에 놓으면 이 칸으로 옮긴다. */
  function findZone(event: DragEvent<HTMLElement>): Zone {
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    if (event.clientY - box.top < TABS_HEIGHT) {
      return 'center';
    }
    const edges: readonly (readonly [Zone, number, boolean])[] = [
      ['left', x, canSplit.row],
      ['right', 1 - x, canSplit.row],
      ['top', y, canSplit.column],
      ['bottom', 1 - y, canSplit.column],
    ];
    const [near] = edges.toSorted((a, b) => a[1] - b[1]);
    return near[1] < EDGE && near[2] ? near[0] : 'center';
  }

  const split = (direction: Direction) =>
    dispatch({ type: 'split', pane: pane.id, direction });
  const reason = isZoomed
    ? '원래 크기로 돌리면 나눌 수 있습니다.'
    : '칸이 좁아 더 나눌 수 없습니다.';
  return (
    <section
      aria-label="작업 칸"
      data-pane={pane.id}
      className="relative flex min-h-0 flex-1 flex-col"
      onPointerDown={() => dispatch({ type: 'focus', pane: pane.id })}
      onFocus={() => dispatch({ type: 'focus', pane: pane.id })}
      onDragOver={(event) => {
        if (dragged) {
          event.preventDefault();
          setZone(findZone(event));
        }
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setZone(null);
        }
      }}
      onDrop={(event) => {
        setZone(null);
        if (dragged) {
          event.preventDefault();
          dispatch({
            type: 'drop',
            key: dragged,
            pane: pane.id,
            zone: findZone(event),
          });
          onDrag(null);
        }
      }}
    >
      <div
        className={joinClasses(
          'flex h-10.5 shrink-0 items-center gap-1 border-b border-(--ade-line) bg-(--ade-side) px-2.5',
          isFocused &&
            !isAlone &&
            'shadow-[inset_0_2px_0_var(--ade-blue)] max-md:shadow-none',
        )}
      >
        {unfoldLeft && (
          <IconButton
            name="왼쪽 칸 펴기"
            keys="⌘B"
            onClick={unfoldLeft}
            className="max-lg:hidden"
          >
            <IconLayoutSidebar size={16} />
          </IconButton>
        )}
        <Tabs pane={pane} onDrag={onDrag} />
        <MenuButton
          name="새로 열기"
          entries={openers}
          className="grid size-7.5 shrink-0 place-items-center rounded-[8px] text-(--ade-muted) hover:bg-(--ade-hover) hover:text-(--ade-ink) aria-expanded:bg-(--ade-hover)"
        >
          <IconPlus size={16} />
        </MenuButton>
        <span className="flex-1" />
        <IconButton
          name="오른쪽으로 나누기"
          keys="⌘\"
          reason={canSplit.row ? undefined : reason}
          disabled={!canSplit.row}
          data-split="row"
          onClick={() => split('row')}
          className="max-md:hidden"
        >
          <IconLayoutColumns size={16} />
        </IconButton>
        <IconButton
          name="아래로 나누기"
          keys="⇧⌘\"
          reason={canSplit.column ? undefined : reason}
          disabled={!canSplit.column}
          data-split="column"
          onClick={() => split('column')}
          className="max-md:hidden"
        >
          <IconLayoutRows size={16} />
        </IconButton>
        {!isAlone && (
          <>
            <IconButton
              name={isZoomed ? '원래 크기로' : '확대'}
              onClick={() =>
                dispatch({ type: 'zoom', pane: isZoomed ? null : pane.id })
              }
              className="max-md:hidden"
            >
              {isZoomed ? (
                <IconArrowsMinimize size={16} />
              ) : (
                <IconArrowsMaximize size={16} />
              )}
            </IconButton>
            <IconButton
              name="이 칸 닫기"
              onClick={() =>
                pane.tabs.length
                  ? ask({ type: 'close-pane', pane: pane.id })
                  : dispatch({ type: 'close-pane', pane: pane.id })
              }
              className="max-md:hidden"
            >
              <IconX size={16} />
            </IconButton>
          </>
        )}
        {unfoldRight && (
          <span className="relative max-lg:hidden">
            <IconButton name="오른쪽 칸 펴기" onClick={unfoldRight}>
              <IconLayoutSidebarRight size={16} />
            </IconButton>
            <span className="pointer-events-none absolute -top-1 -right-1">
              <Unread count={unread} />
            </span>
          </span>
        )}
      </div>
      <TreeContext value={tab ? treeOf(tab) : null}>
        {tab ? <TabContent tab={tab} /> : <EmptyPane entries={openers} />}
      </TreeContext>
      {dragged && zone && (
        <div
          aria-hidden
          className={joinClasses(
            'pointer-events-none absolute z-10 m-1 rounded-[10px] border-2 border-(--ade-blue) bg-[color-mix(in_srgb,var(--ade-blue)_14%,transparent)]',
            zones[zone],
          )}
        />
      )}
    </section>
  );
}

function TabContent({ tab }: { readonly tab: Tab }) {
  switch (tab.kind) {
    case 'session':
      return <SessionView key={tab.id} id={tab.id} />;
    case 'file':
      return <FileView key={tab.id} path={tab.id} />;
    case 'terminal':
      return <TerminalView key={tab.id} id={tab.id} />;
    case 'change':
      return <ChangeView key={tab.id} id={tab.id} />;
    case 'merge':
      return <MergeView key={tab.id} branch={tab.id} />;
    case 'preview':
      return <PreviewView key={tab.id} id={tab.id} />;
    case 'problem':
      return <ProblemView isWide />;
    default:
      throw new Error(`처리하지 않은 탭: ${tab satisfies never}`);
  }
}

/** 새로 열기 메뉴와 빈 칸에 나오는 것. 누른 칸에 연다. */
function useOpeners(pane: string): readonly MenuEntry[] {
  const {
    dispatch,
    layout,
    openTerminal,
    openSession,
    createSession,
    shells,
    can,
    git,
    ask,
    tree,
  } = useWork();
  const branch = git.state?.trees.find((item) => item.id === tree)?.branch;
  const { sessions } = useConversation();
  const isOpen = (tab: Tab) =>
    layout.panes.some((item) =>
      item.tabs.some((other) => tabKey(other) === tabKey(tab)),
    );
  // 탭을 닫아 둔 것만 이름으로 보인다. 열려 있는 것은 탭에서 고르면 된다.
  const closed = sessions.filter(({ id }) => !isOpen({ kind: 'session', id }));
  const hidden = can('shells')
    ? shells.items.filter(({ id }) => !isOpen({ kind: 'terminal', id }))
    : [];
  return [
    ...(can('sessions')
      ? [
          {
            label: '새 세션',
            note: git.state
              ? `${treeName(tree)}, ${branch ?? '브랜치 없음'}`
              : undefined,
            icon: <IconMessageCirclePlus size={16} />,
            onSelect: () => createSession({ pane, tree }),
          },
          ...(git.state
            ? [
                {
                  label: '새 워크트리에서 세션 시작',
                  note: '파일과 브랜치를 따로 둡니다',
                  icon: <IconGitBranch size={16} />,
                  onSelect: () =>
                    ask({
                      type: 'new-tree',
                      onMade: (made) => createSession({ pane, tree: made }),
                    }),
                },
              ]
            : []),
        ]
      : []),
    {
      label: '문제',
      icon: <IconFileText size={16} />,
      onSelect: () => dispatch({ type: 'open', tab: problemTab, pane }),
    },
    ...(can('preview')
      ? [
          {
            label: '미리보기',
            icon: <IconWorld size={16} />,
            onSelect: () =>
              dispatch({
                type: 'open',
                tab: { kind: 'preview', id: previewId(tree) },
                pane,
              }),
          },
        ]
      : []),
    {
      label: can('shells') ? '새 터미널' : '터미널',
      icon: <IconTerminal2 size={16} />,
      end: '⌘J',
      onSelect: () => openTerminal(pane),
    },
    ...(closed.length || hidden.length ? [{ title: '닫아 둔 탭' }] : []),
    ...closed.map((session) => ({
      label: titleOf(session),
      icon: <AssistantIcon />,
      onSelect: () => openSession(session.id, pane),
    })),
    ...hidden.map((shell) => ({
      label: shell.command || shell.name,
      icon: <IconTerminal2 size={16} />,
      onSelect: () =>
        dispatch({
          type: 'open',
          tab: { kind: 'terminal', id: shell.id },
          pane,
        }),
    })),
  ];
}

function EmptyPane({ entries }: { readonly entries: readonly MenuEntry[] }) {
  return (
    <div className="m-auto w-full max-w-72 p-6">
      <h2 className="text-(length:--ade-title) font-bold text-(--ade-ink)">
        무엇을 열까요?
      </h2>
      <p className="mb-3 text-(--ade-muted)">
        오른쪽 파일 목록에서 골라도 됩니다.
      </p>
      {entries.map(
        (entry, index) =>
          'label' in entry && (
            <button
              key={index}
              type="button"
              onClick={entry.onSelect}
              className="-mx-2 flex w-full items-center gap-2 rounded-[8px] px-2 py-1.5 text-left hover:bg-(--ade-hover)"
            >
              {entry.icon}
              {entry.label}
            </button>
          ),
      )}
    </div>
  );
}

function Tabs({
  pane,
  onDrag,
}: {
  readonly pane: Pane;
  readonly onDrag: (key: string | null) => void;
}) {
  const { dispatch } = useWork();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pane.active]);
  return (
    <div
      ref={list}
      className="flex min-w-0 [scrollbar-width:none] gap-1 overflow-x-auto"
    >
      {pane.tabs.map((tab) => (
        <PaneTab
          key={tabKey(tab)}
          tab={tab}
          isOn={tabKey(tab) === pane.active}
          onSelect={() => dispatch({ type: 'open', tab })}
          onDrag={onDrag}
        />
      ))}
    </div>
  );
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function PaneTab({
  tab,
  isOn,
  onSelect,
  onDrag,
}: {
  readonly tab: Tab;
  readonly isOn: boolean;
  readonly onSelect: () => void;
  readonly onDrag: (key: string | null) => void;
}) {
  const { files, shells, closeTab, treeOf, git } = useWork();
  const session = useSession(tab.kind === 'session' ? tab.id : '');
  const shell = tab.kind === 'terminal' ? shells.find(tab.id) : undefined;
  const isRunning = shell !== undefined && shell.command !== null;
  const isUnsaved = tab.kind === 'file' && isDirty(files[tab.id]);
  const name =
    tab.kind === 'session'
      ? (session?.title ?? '새 세션')
      : tab.kind === 'file'
        ? nameOf(tab.id)
        : tab.kind === 'terminal'
          ? shell?.command || (shell?.name ?? '터미널')
          : tab.kind === 'change'
            ? nameOf(parseChangeKey(tab.id).path) + ' 변경'
            : tab.kind === 'merge'
              ? '충돌 풀기'
              : tab.kind === 'preview'
                ? '미리보기'
                : '문제';
  const tree = treeOf(tab);
  const place = git.state?.trees.find((item) => item.id === tree);
  // 같은 이름의 탭이 여럿일 수 있어, 오래 머물면 어느 워크트리의 것인지 보인다.
  const hint = [
    tab.kind === 'file' ? parseFileKey(tab.id).path : name,
    session && statusNames[session.status],
    isRunning && '실행 중',
    place && treeName(tree),
    place?.branch,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div
      className={joinClasses(
        'flex h-7.5 max-w-52 shrink-0 items-center rounded-[8px] pr-1 hover:bg-(--ade-hover)',
        isOn ? 'bg-(--ade-hover)' : 'text-(--ade-muted)',
      )}
    >
      <button
        type="button"
        draggable
        aria-current={isOn}
        data-tip={hint}
        onClick={onSelect}
        onAuxClick={(event) => {
          if (event.button === 1) {
            closeTab(tab);
          }
        }}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', '');
          onDrag(tabKey(tab));
        }}
        onDragEnd={() => onDrag(null)}
        className="flex h-full min-w-0 items-center gap-1.75 rounded-[8px] pr-1 pl-2.5 text-(length:--ade-m) aria-[current=true]:font-medium"
      >
        {tab.kind === 'session' ? (
          <AssistantIcon />
        ) : tab.kind === 'file' ? (
          <FileIcon path={tab.id} />
        ) : tab.kind === 'terminal' ? (
          <IconTerminal2 size={16} aria-hidden />
        ) : tab.kind === 'preview' ? (
          <IconWorld size={16} aria-hidden />
        ) : tab.kind === 'change' ? (
          <IconFileDiff size={16} aria-hidden />
        ) : tab.kind === 'merge' ? (
          <IconGitMerge size={16} aria-hidden />
        ) : (
          <IconFileText size={16} aria-hidden />
        )}
        <span className="truncate">{name}</span>
        {session && <SessionState state={session.status} isQuiet />}
        {isUnsaved && (
          <span className="size-2 shrink-0 rounded-full bg-(--ade-ink)">
            <span className="visually-hidden">저장하지 않음</span>
          </span>
        )}
        {isRunning && (
          <span className="size-2 shrink-0 rounded-full bg-(--ade-live)">
            <span className="visually-hidden">실행 중</span>
          </span>
        )}
      </button>
      <button
        type="button"
        aria-label={name + ' 닫기'}
        onClick={() => closeTab(tab)}
        className="grid size-5 shrink-0 place-items-center rounded-[6px] text-(--ade-muted) hover:bg-(--ade-line-strong) hover:text-(--ade-ink)"
      >
        <IconX size={13} aria-hidden />
      </button>
    </div>
  );
}
