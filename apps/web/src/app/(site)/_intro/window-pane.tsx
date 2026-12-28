import type { KeyboardEventHandler, ReactNode } from 'react';

interface WindowPaneProps {
  readonly sidebarOpen: boolean;
  readonly sidebar: ReactNode;
  readonly sidebarLabel: string;
  readonly preview?: boolean;
  readonly onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  readonly children: ReactNode;
}

export function WindowPane({
  sidebarOpen,
  sidebar,
  sidebarLabel,
  preview = false,
  onKeyDown,
  children,
}: WindowPaneProps) {
  return (
    <div
      className="yl-pane relative min-h-0 flex-1"
      data-sidebar={sidebarOpen}
      onKeyDown={onKeyDown}
    >
      <nav
        aria-label={sidebarLabel}
        className="yl-rail absolute inset-y-0 left-0 flex flex-col gap-1 overflow-y-auto"
        aria-hidden={preview || !sidebarOpen}
        inert={!sidebarOpen}
      >
        {sidebar}
      </nav>
      <div className="yl-sheet relative flex h-full min-w-0 flex-col overflow-hidden">
        {children}
      </div>
    </div>
  );
}
