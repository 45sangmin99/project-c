import {
  IconChevronDown,
  IconFolder,
  IconGitBranch,
  IconPlus,
} from '@tabler/icons-react';
import type { Session } from './sessions-state';
import { useWork, useWorkTree } from './ade-context';
import { treeName } from './git-state';
import { MenuButton } from './menu-button';

const look =
  'inline-flex h-7.5 min-w-0 items-center gap-1.5 rounded-[8px] px-2 text-(length:--ade-m) enabled:hover:bg-(--ade-hover) aria-expanded:bg-(--ade-hover)';

/** 오른쪽 칸에 어느 워크트리를 보일지 고른다. */
export function TreeMenu({
  isBranch = false,
}: {
  readonly isBranch?: boolean;
}) {
  const { git, tree, showTree } = useWork();
  const current = useWorkTree(tree);
  const Icon = isBranch ? IconGitBranch : IconFolder;
  return (
    <MenuButton
      name="워크트리 고르기"
      className={look + ' font-medium'}
      entries={(git.state?.trees ?? []).map((item) => ({
        label: treeName(item.id),
        note: item.branch ?? '브랜치 없음',
        icon: <IconFolder size={16} />,
        isOn: item.id === tree,
        onSelect: () => showTree(item.id),
      }))}
    >
      <Icon size={14} aria-hidden className="text-(--ade-muted)" />
      <span className="truncate">
        {isBranch ? (current?.branch ?? '브랜치 없음') : treeName(tree)}
      </span>
      <IconChevronDown size={14} aria-hidden className="text-(--ade-muted)" />
    </MenuButton>
  );
}

/** 세션이 일할 워크트리를 고른다. */
export function SessionTreeMenu({ session }: { readonly session: Session }) {
  const { git, send, ask, isBlocked } = useWork();
  const current = useWorkTree(session.tree);
  const move = (tree: string) =>
    send({ type: 'session.update', data: { session: session.id, tree } });
  return (
    <MenuButton
      name="워크트리 바꾸기"
      disabled={isBlocked || session.active !== null}
      className={look}
      entries={[
        { title: '워크트리' },
        ...(git.state?.trees ?? []).map((item) => ({
          label: treeName(item.id),
          note: item.branch ?? '브랜치 없음',
          icon: <IconFolder size={16} />,
          isOn: item.id === session.tree,
          onSelect: () => {
            if (item.id !== session.tree) {
              move(item.id);
            }
          },
        })),
        {
          label: '새 워크트리 만들기',
          icon: <IconPlus size={16} />,
          onSelect: () =>
            ask({
              type: 'new-tree',
              from: current?.branch ?? undefined,
              onMade: move,
            }),
        },
      ]}
    >
      <IconFolder size={14} aria-hidden />
      <span className="truncate">{treeName(session.tree)}</span>
      <IconChevronDown size={14} aria-hidden />
    </MenuButton>
  );
}

/** 이 워크트리에서 꺼낼 브랜치를 고른다. 다른 워크트리가 꺼내 둔 브랜치를 고르면 세션이 그리로 옮겨 간다. */
export function SessionBranchMenu({ session }: { readonly session: Session }) {
  const { git, send, ask, isBlocked } = useWork();
  const { tree } = session;
  const current = useWorkTree(tree);
  const { state } = git;
  async function change(branch: string) {
    const files = await git.switchBranch(tree, branch);
    if (files.length) {
      ask({ type: 'clash', tree, branch, files });
    }
  }
  return (
    <MenuButton
      name="브랜치 바꾸기"
      disabled={isBlocked || session.active !== null}
      className={look}
      entries={[
        { title: treeName(tree) + '의 브랜치' },
        ...(state?.branches ?? []).map(({ name }) => {
          const holder = state?.trees.find((item) => item.branch === name);
          const isAway = holder !== undefined && holder.id !== tree;
          return {
            label: name,
            note: isAway
              ? treeName(holder.id) + ' 워크트리로 옮겨 갑니다'
              : undefined,
            icon: <IconGitBranch size={16} />,
            isOn: name === current?.branch,
            onSelect: () => {
              if (isAway) {
                send({
                  type: 'session.update',
                  data: { session: session.id, tree: holder.id },
                });
              } else if (name !== current?.branch) {
                change(name).catch((error: unknown) =>
                  ask({
                    type: 'failed',
                    title: '브랜치를 바꾸지 못했습니다',
                    error,
                  }),
                );
              }
            },
          };
        }),
        {
          label: '새 브랜치 만들기',
          icon: <IconPlus size={16} />,
          onSelect: () => ask({ type: 'new-branch', tree }),
        },
      ]}
    >
      <IconGitBranch size={14} aria-hidden />
      <span className="truncate">{current?.branch ?? '브랜치 없음'}</span>
      <IconChevronDown size={14} aria-hidden />
    </MenuButton>
  );
}
