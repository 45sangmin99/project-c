import type {
  WorkspaceImage,
  WorkspaceInput,
  WorkspaceStatus,
} from '@project-c/contracts';
import { createContext, type Dispatch, use, useMemo } from 'react';
import type { PracticeProps } from '../practice/practice-workspace';
import type { FileList, PracticeLink } from '../practice/use-practice-link';
import { fileKey } from './file-key';
import type { WorkTree } from './git-state';
import type { Layout, LayoutAction, Tab } from './layout';
import type { OpenFiles } from './open-files';
import { type Session, type SessionStatus, statusOf } from './sessions-state';
import type { Settings, Theme } from './settings';
import { groupTurns, sessionTitle, type Turn } from './turns';
import type { Git } from './use-git';
import type { FileActions } from './use-open-files';
import type { DeliverableCheck } from './deliverables';
import type { Talk } from './staff';
import type { Notes } from './use-notes';
import type { Preview } from './use-preview';
import type { Shells } from './use-shells';
import type { TreeLists } from './use-tree-lists';

export type RightView = 'chat' | 'files' | 'changes';
export type LeftView = 'problem' | 'sessions';
export type Column = 'left' | 'center' | 'right';

/** 화면을 덮고 묻는 것 */
export type Question =
  | { readonly type: 'submit' }
  | { readonly type: 'exit' }
  | { readonly type: 'close-file'; readonly path: string }
  | { readonly type: 'delete-file'; readonly path: string }
  | { readonly type: 'close-terminal'; readonly id: string }
  | { readonly type: 'close-pane'; readonly pane: string }
  | { readonly type: 'remove-session'; readonly session: string }
  /** 이름을 받아 새 워크트리를 만든 다음 할 일 */
  | {
      readonly type: 'new-tree';
      readonly from?: string;
      readonly onMade: (tree: string) => void;
    }
  | { readonly type: 'new-branch'; readonly tree: string }
  /** 커밋하지 않은 변경이 겹쳐 브랜치를 바꾸지 못했다. */
  | {
      readonly type: 'clash';
      readonly tree: string;
      readonly branch: string;
      readonly files: readonly string[];
    }
  | { readonly type: 'merge'; readonly branch: string }
  | {
      readonly type: 'failed';
      readonly title: string;
      readonly error: unknown;
    }
  | {
      readonly type: 'undo';
      readonly session: string;
      readonly requestId: string;
    };

export interface DraftImage extends WorkspaceImage {
  readonly id: string;
  readonly name: string;
}
export interface OpenChat {
  readonly person: string;
  /** 확인한 내용에서 넘어왔으면 그 말의 자리 */
  readonly line?: number;
}
/** 보내기 전의 요청. 탭을 옮기거나 닫아도 세션마다 남는다. */
export interface Draft {
  readonly text: string;
  readonly files: readonly string[];
  readonly images: readonly DraftImage[];
  /** 확인한 내용이나 담당자의 답처럼 함께 전할 글 */
  readonly quotes: readonly { readonly label: string; readonly text: string }[];
}
/** 충돌한 곳마다 고른 답 */
export type MergeChoice =
  | { readonly kind: 'ours' | 'theirs' | 'both' }
  | { readonly kind: 'edit'; readonly text: string };
export type MergeChoices = Readonly<Record<string, MergeChoice>>;

export const emptyDraft: Draft = {
  text: '',
  files: [],
  images: [],
  quotes: [],
};

/** 배치와 파일. AI의 답이 오는 동안에는 바뀌지 않는다. */
export interface Work {
  readonly problem: PracticeProps;
  readonly attempt: WorkspaceStatus;
  readonly send: (message: WorkspaceInput) => boolean;
  /** 서버가 지원하는 기능인지. 없으면 버튼을 숨긴다. */
  readonly can: (feature: string) => boolean;
  /** 연결이 끊겼거나 시간이 멈춰 아무것도 바꿀 수 없다. */
  readonly isBlocked: boolean;
  readonly layout: Layout;
  readonly dispatch: Dispatch<LayoutAction>;
  readonly lists: TreeLists;
  readonly files: OpenFiles;
  readonly fileActions: FileActions;
  /** 파일은 워크트리까지 담은 열쇠(file-key.ts)로 가리킨다. */
  readonly openFile: (key: string, isFromChat?: boolean) => void;
  readonly openTerminal: (pane?: string) => void;
  /** 아래에 터미널을 열고 명령을 실행한다. */
  readonly runInTerminal: (command: string, tree: string) => void;
  readonly preview: Preview;
  readonly git: Git;
  /** 오른쪽 칸에 보이는 워크트리. 보는 탭을 따라가고, 목록에서 직접 고를 수도 있다. */
  readonly tree: string;
  readonly showTree: (tree: string) => void;
  readonly treeOf: (tab: Tab) => string;
  /** 브랜치마다 충돌을 어떻게 풀지 고른 것. 탭을 닫아도 남는다. */
  readonly mergeChoices: Readonly<Record<string, MergeChoices>>;
  readonly changeMergeChoices: (
    branch: string,
    change: (choices: MergeChoices) => MergeChoices,
  ) => void;
  readonly shells: Shells;
  readonly openSession: (id: string, pane?: string) => void;
  /** 새 세션을 만들어 연다. from을 넣으면 그 답까지 이어받는다. */
  readonly createSession: (options?: {
    readonly pane?: string;
    readonly from?: { readonly session: string; readonly requestId: string };
    readonly title?: string;
    readonly tree?: string;
  }) => void;
  readonly closeTab: (tab: Tab) => void;
  readonly ask: (question: Question) => void;
  readonly notes: Notes;
  /** 담당자마다 나눈 대화. 비어 있으면 채팅이 없는 문제다. */
  readonly hasChat: boolean;
  /** 열어 둔 대화. 없으면 목록을 보인다. */
  readonly chat: OpenChat | null;
  readonly openChat: (person: string | null, line?: number) => void;
  readonly deliverables: readonly DeliverableCheck[];
  /** 제출할 파일이 있는 워크트리. main을 꺼낸 곳이 없으면 undefined다. */
  readonly submitTree: string | undefined;
  readonly drafts: Readonly<Record<string, Draft>>;
  readonly changeDraft: (
    session: string,
    change: (draft: Draft) => Draft,
  ) => void;
  /** 마지막으로 본 세션. 담당자의 답과 확인한 내용은 여기에 붙는다. */
  readonly currentSession: string;
  readonly left: LeftView;
  readonly showLeft: (view: LeftView) => void;
  readonly right: RightView;
  readonly showRight: (view: RightView) => void;
  readonly folded: { readonly left: boolean; readonly right: boolean };
  readonly toggleSide: (side: 'left' | 'right') => void;
  readonly settings: Settings;
  readonly theme: Theme;
  readonly changeSettings: (next: Partial<Settings>) => void;
}

/** 오가는 대화. AI가 답하는 동안 자주 바뀐다. */
export interface Conversation {
  readonly link: PracticeLink;
  readonly sessions: readonly Session[];
  readonly talks: readonly Talk[];
  readonly unread: number;
}

/** 화면의 이 부분이 어느 워크트리의 것인지. 대화 속의 경로는 그 세션이 일하는 워크트리의 파일이다. */
export const TreeContext = createContext<string | null>(null);

export const WorkContext = createContext<Work | null>(null);
export const ConversationContext = createContext<Conversation | null>(null);

export function useWork(): Work {
  const work = use(WorkContext);
  if (!work) {
    throw new Error('AdeScreen 안에서만 쓸 수 있습니다');
  }
  return work;
}

export function useConversation(): Conversation {
  const conversation = use(ConversationContext);
  if (!conversation) {
    throw new Error('AdeScreen 안에서만 쓸 수 있습니다');
  }
  return conversation;
}

const noFiles: FileList = [];

/** 지금 워크트리의 파일을 찾고 연다. */
export function useTreeFiles(): {
  readonly tree: string;
  readonly list: FileList;
  readonly open: (path: string, isFromChat?: boolean) => void;
} {
  const { lists, tree: shown, openFile } = useWork();
  const tree = use(TreeContext) ?? shown;
  return {
    tree,
    list: lists[tree] ?? noFiles,
    open: (path, isFromChat) => openFile(fileKey(tree, path), isFromChat),
  };
}

export function useWorkTree(id: string): WorkTree | undefined {
  return useWork().git.state?.trees.find((tree) => tree.id === id);
}

export function titleOf(session: Session): string {
  return (
    session.title ?? sessionTitle(groupTurns(session.history, session.messages))
  );
}

/** 세션 하나와 거기에서 계산한 것. 방금 만들어 서버가 아직 모르면 undefined다. */
export function useSession(id: string):
  | {
      readonly session: Session;
      readonly turns: readonly Turn[];
      readonly title: string;
      readonly status: SessionStatus;
    }
  | undefined {
  const { sessions } = useConversation();
  const session = sessions.find((item) => item.id === id);
  const history = session?.history;
  const messages = session?.messages;
  const turns = useMemo(
    () => groupTurns(history ?? [], messages ?? []),
    [history, messages],
  );
  return (
    session && {
      session,
      turns,
      title: session.title ?? sessionTitle(turns),
      status: statusOf(session),
    }
  );
}
