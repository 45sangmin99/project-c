import {
  IconDots,
  IconFileText,
  IconFolder,
  IconGitBranch,
  IconLayoutSidebar,
  IconMessageCircle,
  IconPencil,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import { useState } from 'react';
import {
  useConversation,
  useSession,
  useWork,
  useWorkTree,
} from './ade-context';
import { AssistantIcon } from './assistant-icon';
import { IconButton, TextButton } from './buttons';
import { ColumnTab } from './column-tab';
import { treeName } from './git-state';
import { joinClasses } from './join-classes';
import { activeTab, findPane } from './layout';
import { MenuButton } from './menu-button';
import { NotesPanel } from './notes-panel';
import { ProblemView } from './problem-view';
import { SessionState } from './session-state';
import { lastUsed, statusOf } from './sessions-state';

export function LeftColumn() {
  const { left, showLeft, toggleSide } = useWork();
  const { sessions } = useConversation();
  const waiting = sessions.filter(
    (session) => statusOf(session) === 'waiting',
  ).length;
  return (
    <>
      <div className="flex h-10.5 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2.5">
        <ColumnTab
          isOn={left === 'problem'}
          onSelect={() => showLeft('problem')}
        >
          <IconFileText size={16} aria-hidden />
          문제
        </ColumnTab>
        <ColumnTab
          isOn={left === 'sessions'}
          onSelect={() => showLeft('sessions')}
        >
          <IconMessageCircle size={16} aria-hidden />
          세션
          {waiting > 0 && (
            <span className="grid h-4.5 min-w-4.5 place-items-center rounded-[9px] bg-(--ade-warn-line) px-1 text-(length:--ade-xs) font-semibold text-[#18181b]">
              <span className="visually-hidden">확인이 필요한 세션 </span>
              {waiting}
            </span>
          )}
        </ColumnTab>
        <span className="flex-1" />
        <IconButton
          name="왼쪽 칸 접기"
          keys="⌘B"
          onClick={() => toggleSide('left')}
          className="max-lg:hidden"
        >
          <IconLayoutSidebar size={16} />
        </IconButton>
      </div>
      {left === 'problem' ? <ProblemView /> : <SessionList />}
      <NotesPanel />
    </>
  );
}

function SessionList() {
  const { can, createSession, isBlocked, git, ask, tree } = useWork();
  const { sessions } = useConversation();
  const sorted = sessions.toSorted((a, b) => lastUsed(b) - lastUsed(a));
  return (
    <>
      {can('sessions') && (
        <div className="flex shrink-0 gap-2 px-3 pt-3 pb-1">
          <TextButton
            look="line"
            isLarge
            disabled={isBlocked}
            onClick={() => createSession({ tree })}
            className="flex-1 bg-(--ade-bg)"
          >
            <IconPlus size={15} aria-hidden />새 세션
          </TextButton>
          {git.state && (
            <TextButton
              look="line"
              isLarge
              disabled={isBlocked}
              data-tip="새 워크트리에서 세션 시작"
              data-tip-text="파일과 브랜치를 따로 두고 새 세션을 시작합니다."
              onClick={() =>
                ask({
                  type: 'new-tree',
                  onMade: (made) => createSession({ tree: made }),
                })
              }
              className="flex-1 bg-(--ade-bg)"
            >
              <IconGitBranch size={15} aria-hidden />새 워크트리
            </TextButton>
          )}
        </div>
      )}
      <ul className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto p-2">
        {sorted.map(({ id }) => (
          <SessionRow key={id} id={id} />
        ))}
      </ul>
    </>
  );
}

const clock = new Intl.DateTimeFormat('ko-KR', { timeStyle: 'short' });

function SessionRow({ id }: { readonly id: string }) {
  const { layout, openSession, ask, send, can } = useWork();
  const { link } = useConversation();
  const [isRenaming, setIsRenaming] = useState(false);
  const found = useSession(id);
  const place = useWorkTree(found?.session.tree ?? '');
  if (!found) {
    return null;
  }
  const { session, title, status } = found;
  const shown = activeTab(findPane(layout, layout.focus));
  const isOn = shown?.kind === 'session' && shown.id === id;
  const at = lastUsed(session);
  const rename = (name: string) => {
    setIsRenaming(false);
    const next = name.trim();
    if (next && next !== title) {
      send({ type: 'session.update', data: { session: id, title: next } });
    }
  };
  if (isRenaming) {
    return (
      <li className="px-3 py-2.5">
        <input
          ref={(node) => {
            // 메뉴가 닫히며 초점을 되돌린 다음에 옮긴다.
            setTimeout(() => node?.select(), 0);
          }}
          aria-label="세션 이름"
          maxLength={40}
          defaultValue={title}
          onBlur={(event) => rename(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (event.key === 'Enter') {
              rename(event.currentTarget.value);
            } else if (event.key === 'Escape') {
              event.currentTarget.value = title;
              setIsRenaming(false);
            }
          }}
          className="w-full rounded-[8px] border border-(--ade-blue) bg-(--ade-bg) px-2 py-1 [font-family:inherit] text-(length:--ade-l) focus-visible:outline-none"
        />
      </li>
    );
  }
  return (
    <li
      className={joinClasses(
        'group flex items-start rounded-[10px] pr-1.5 hover:bg-(--ade-hover)',
        isOn && 'bg-(--ade-hover)',
      )}
    >
      <button
        type="button"
        aria-current={isOn}
        onClick={() => openSession(id)}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-[10px] px-3 py-2.5 text-left"
      >
        <span className="mt-0.75">
          <AssistantIcon />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block truncate font-medium">{title}</strong>
          <span className="flex items-center gap-1.5 text-(length:--ade-s) text-(--ade-muted)">
            <SessionState state={status} />
            <span className="truncate">{link.current.model}</span>
            {at > 0 && (
              <span className="shrink-0">{clock.format(new Date(at))}</span>
            )}
          </span>
          {place && (
            <span className="flex min-w-0 items-center gap-1 text-(length:--ade-s) text-(--ade-muted)">
              <IconFolder size={13} aria-hidden />
              <span className="truncate">{treeName(session.tree)}</span>
              <IconGitBranch size={13} aria-hidden className="ml-1" />
              <span className="truncate">{place.branch ?? '브랜치 없음'}</span>
            </span>
          )}
        </span>
      </button>
      {can('sessions') && (
        <MenuButton
          name="관리"
          className="mt-1.5 grid size-7 shrink-0 place-items-center rounded-[8px] text-(--ade-muted) opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-(--ade-line-strong) aria-expanded:opacity-100 [@media(hover:none)]:opacity-100"
          entries={[
            {
              label: '이름 바꾸기',
              icon: <IconPencil size={16} />,
              onSelect: () => setIsRenaming(true),
            },
            {
              label: '지우기',
              icon: <IconTrash size={16} />,
              onSelect: () => ask({ type: 'remove-session', session: id }),
            },
          ]}
        >
          <IconDots size={16} aria-hidden />
        </MenuButton>
      )}
    </li>
  );
}
