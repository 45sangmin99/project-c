import {
  IconFiles,
  IconGitCompare,
  IconLayoutSidebarRight,
  IconMessages,
} from '@tabler/icons-react';
import { useConversation, useWork, useWorkTree } from './ade-context';
import { IconButton } from './buttons';
import { ChangesPanel } from './changes-panel';
import { ColumnTab } from './column-tab';
import { ChangeCount } from './diff-view';
import { FileExplorer } from './file-explorer';
import { sumChanges } from './git-state';
import { Unread } from './header';
import { StaffChat } from './staff-chat';

export function RightColumn() {
  const { right, showRight, toggleSide, git, tree, hasChat } = useWork();
  const changes = useWorkTree(tree)?.changes ?? [];
  const { unread } = useConversation();
  return (
    <>
      <div className="flex h-10.5 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2.5">
        {hasChat && (
          <ColumnTab isOn={right === 'chat'} onSelect={() => showRight('chat')}>
            <IconMessages size={16} aria-hidden />
            채팅
            <Unread count={unread} />
          </ColumnTab>
        )}
        <ColumnTab isOn={right === 'files'} onSelect={() => showRight('files')}>
          <IconFiles size={16} aria-hidden />
          파일
        </ColumnTab>
        {git.state && (
          <ColumnTab
            isOn={right === 'changes'}
            onSelect={() => showRight('changes')}
          >
            <IconGitCompare size={16} aria-hidden />
            변경
            {changes.length > 0 && (
              <span className="text-(length:--ade-s) font-[400]">
                <ChangeCount {...sumChanges(changes)} />
              </span>
            )}
          </ColumnTab>
        )}
        <span className="flex-1" />
        <IconButton
          name="오른쪽 칸 접기"
          onClick={() => toggleSide('right')}
          className="max-lg:hidden"
        >
          <IconLayoutSidebarRight size={16} />
        </IconButton>
      </div>
      {right === 'chat' ? (
        <StaffChat />
      ) : right === 'files' ? (
        <FileExplorer />
      ) : (
        <ChangesPanel />
      )}
    </>
  );
}
