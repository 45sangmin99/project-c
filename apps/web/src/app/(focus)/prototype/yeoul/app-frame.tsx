import type { ReactNode } from 'react';
import {
  AppFrame as MacFrame,
  type AppFrameProps,
} from '@/components/solver/mac-desktop/app-frame';
import type { Tile } from './workspace';
import { TITLES, type App } from './chrome';
import { WindowBody, WindowName, type NavigationTarget } from './window-ui';

interface YeoulFrameProps extends Omit<
  AppFrameProps,
  'title' | 'caption' | 'children'
> {
  readonly app: App;
  readonly name: string;
  readonly tile?: Tile;
  readonly selected: NavigationTarget;
  readonly onNavigate: (target: NavigationTarget) => void;
  readonly children: ReactNode;
}

export function AppFrame({
  app,
  name,
  selected,
  onNavigate,
  children,
  ...frame
}: YeoulFrameProps) {
  return (
    <MacFrame
      {...frame}
      app={app}
      title={TITLES[app]}
      caption={<WindowName app={app} />}
    >
      {({ sidebarOpen, closeDrawer }) => (
        <WindowBody
          app={app}
          name={name}
          selected={selected}
          sidebarOpen={sidebarOpen}
          onNavigate={(target) => {
            closeDrawer();
            onNavigate(target);
          }}
        >
          {children}
        </WindowBody>
      )}
    </MacFrame>
  );
}
