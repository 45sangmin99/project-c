import {
  IconFolder,
  IconGitBranch,
  IconPlayerStopFilled,
} from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { useWork, useWorkTree } from './ade-context';
import { treeName } from './git-state';
import { TextButton } from './buttons';

export function TerminalView({ id }: { readonly id: string }) {
  const { shells, isBlocked } = useWork();
  const { host } = shells;
  const shell = shells.find(id);
  const tree = useWorkTree(shell?.tree ?? '');
  const container = useRef<HTMLDivElement>(null);
  const isOpen = shell?.isOpen === true;
  useEffect(() => {
    const node = container.current;
    if (!node) {
      return;
    }
    const terminal = host(id);
    terminal.mount(node).catch(reportError);
    const observer = new ResizeObserver(() => terminal.resize());
    observer.observe(node);
    return () => {
      observer.disconnect();
      terminal.unmount();
    };
  }, [host, id]);
  return (
    <>
      <div className="flex h-8.5 shrink-0 items-center gap-1.5 border-b border-(--ade-line) pr-2 pl-4 text-(length:--ade-m) text-(--ade-muted)">
        <IconFolder size={14} aria-hidden />
        {tree && shell ? (
          <>
            {treeName(shell.tree)}
            <IconGitBranch size={14} aria-hidden className="ml-1.5" />
            {tree.branch ?? '브랜치 없음'}
          </>
        ) : (
          '/workspace'
        )}
        <span className="flex-1" />
        {shell && shell.command !== null && (
          <TextButton
            data-tip="명령 멈추기"
            data-tip-keys="⌃C"
            disabled={isBlocked}
            onClick={() => {
              shells.interrupt(id);
              host(id).focus();
            }}
          >
            <IconPlayerStopFilled size={13} aria-hidden />
            멈추기
          </TextButton>
        )}
        {shell && !isOpen && (
          <TextButton
            disabled={isBlocked}
            onClick={() => {
              shells.reopen(id);
              host(id).focus();
            }}
          >
            다시 열기
          </TextButton>
        )}
      </div>
      <div
        ref={container}
        aria-label="터미널"
        inert={isBlocked || !isOpen}
        className="min-h-0 flex-1 overflow-hidden bg-(--ade-side) py-2 pl-4"
      />
    </>
  );
}
