import { PaperIcon } from '@/components/solver/mac-desktop/paper-icon';
import { WindowPane } from '@/components/solver/mac-desktop/window-pane';
import {
  CalendarDays,
  FileText,
  FolderClosed,
  Hash,
  ListChecks,
  MessageCircle,
  Paperclip,
  Pin,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/solver/desktop-art';
import { Artwork, TITLES, type App } from './chrome';
import { FILES } from './task';

export { PaperIcon };

export type NavigationTarget = App | 'pin' | 'schedule' | 'scope' | 'attach';

interface Link {
  readonly icon: LucideIcon;
  readonly label: string;
  readonly target: NavigationTarget;
}

const channel: Link = { icon: Hash, label: '서비스운영', target: 'slack' };
const brief: Link = { icon: Pin, label: '업무 요청', target: 'slack' };
const chat: Link = { icon: MessageCircle, label: 'Orca 대화', target: 'orca' };
const notice: Link = { icon: FileText, label: '공지문', target: 'vsc' };

const GROUP_NAMES: Record<App, string> = {
  slack: '여울',
  files: '즐겨찾기',
  orca: '작업 공간',
  vsc: '문서',
};

const LINKS: Record<App, readonly Link[]> = {
  slack: [
    channel,
    { icon: Pin, label: '고정 요청', target: 'pin' },
    { icon: FolderClosed, label: '공유 파일', target: 'files' },
  ],
  files: [
    { icon: FolderClosed, label: '프로젝트', target: 'files' },
    { icon: CalendarDays, label: '점검 일정', target: 'schedule' },
    { icon: ListChecks, label: '서비스 영향', target: 'scope' },
  ],
  orca: [
    { ...chat, label: '현재 대화' },
    brief,
    { icon: Paperclip, label: '파일 첨부', target: 'attach' },
    notice,
  ],
  vsc: [notice, brief, chat],
};

interface WindowBodyProps {
  readonly app: App;
  readonly name: string;
  readonly sidebarOpen: boolean;
  readonly selected?: NavigationTarget;
  readonly onNavigate?: (target: NavigationTarget) => void;
  readonly children: ReactNode;
}

export function WindowBody({
  app,
  name,
  sidebarOpen,
  selected = app,
  onNavigate,
  children,
}: WindowBodyProps) {
  return (
    <WindowPane
      sidebarOpen={sidebarOpen}
      sidebarLabel={GROUP_NAMES[app]}
      preview={!onNavigate}
      sidebar={
        <>
          <strong className="text-caption px-2 py-1">{GROUP_NAMES[app]}</strong>
          {LINKS[app].map(({ icon: Icon, label, target }) => {
            const content = (
              <>
                <Icon size={16} />
                {label}
              </>
            );
            const className =
              'yl-rail-item label-button flex min-h-control-sm items-center gap-2 px-2 text-left';
            return onNavigate ? (
              <button
                key={target}
                className={className}
                aria-current={target === selected ? 'page' : undefined}
                onClick={() => onNavigate(target)}
              >
                {content}
              </button>
            ) : (
              <span
                key={target}
                className={className}
                data-selected={target === selected}
              >
                {content}
              </span>
            );
          })}
          <span className="yl-rail-user text-cell mt-auto flex items-center gap-2 px-2 py-2">
            <Avatar me size={26} />
            <span className="min-w-0 truncate">{name}</span>
          </span>
        </>
      }
    >
      {children}
    </WindowPane>
  );
}

export function WindowName({ app }: { readonly app: App }) {
  return (
    <>
      <span className="yl-art size-icon-xl">
        <Artwork app={app} />
      </span>
      {TITLES[app]}
    </>
  );
}

export function ChannelTitle({
  pinned = false,
  onPin,
}: {
  readonly pinned?: boolean;
  readonly onPin?: () => void;
}) {
  return (
    <h2 className="yl-heading flex shrink-0 items-center gap-1.5">
      <Hash size={18} />
      {pinned ? '고정된 업무 요청' : '서비스운영'}
      <span className="yl-members text-caption ml-auto flex items-center gap-1 text-body">
        <Users size={16} />2
      </span>
      {onPin ? (
        <button
          className="yl-subtle grid size-icon-button place-items-center"
          aria-label={pinned ? '대화로 돌아가기' : '고정된 업무 요청 보기'}
          aria-pressed={pinned}
          onClick={onPin}
        >
          <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
        </button>
      ) : (
        <Pin size={16} aria-hidden="true" />
      )}
    </h2>
  );
}

export function ChatTitle({ count }: { readonly count: number }) {
  return (
    <h2 className="yl-heading flex shrink-0 items-center gap-2">
      여울페이 점검 공지 작성
      {count > 0 && (
        <span
          className="text-caption ml-auto flex shrink-0 items-center gap-1 text-body"
          aria-label={`첨부 파일 ${count}개`}
        >
          <Paperclip size={16} />
          {count}
        </span>
      )}
    </h2>
  );
}

export function AttachmentName({ id }: { readonly id: keyof typeof FILES }) {
  return (
    <span className="yl-attached text-caption inline-flex items-center gap-1.5 px-2 py-1 text-body">
      <PaperIcon />
      {FILES[id].name}
    </span>
  );
}
