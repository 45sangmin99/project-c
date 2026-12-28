import { useState } from 'react';
import { bringToFront, type AppId, type Bounds } from '../windows';

export interface Windows {
  readonly stack: AppId[];
  readonly minimized: readonly AppId[];
  readonly maximized: readonly AppId[];
  readonly positions: Partial<Record<AppId, Bounds>>;
  readonly active?: AppId;
  readonly hidden: boolean;
  readonly unread: boolean;
  readonly tiled: boolean;
  readonly open: (app: AppId) => void;
  readonly close: (app: AppId, minimize?: boolean) => void;
  readonly maximize: (app: AppId) => void;
  readonly place: (app: AppId, box: Bounds) => void;
  readonly reset: () => void;
  readonly toggleTiles: () => void;
  readonly showDesktop: () => void;
}

export function useWindows(initial?: AppId): Windows {
  const [stack, setStack] = useState<AppId[]>(initial ? [initial] : []);
  const [minimized, setMinimized] = useState<AppId[]>([]);
  const [positions, setPositions] = useState<Partial<Record<AppId, Bounds>>>(
    {},
  );
  const [maximized, setMaximized] = useState<AppId[]>([]);
  const [tiled, setTiled] = useState(false);
  const [tileZoom, setTileZoom] = useState<AppId>();
  const [hidden, setHidden] = useState(false);
  const [unread, setUnread] = useState(true);
  const active = hidden ? undefined : stack.at(-1);
  function open(app: AppId) {
    if (tileZoom && tileZoom !== app) {
      setTileZoom(undefined);
    }
    if (app === 'slack') {
      setUnread(false);
    }
    if (hidden) {
      setMinimized((prev) => [...prev, ...stack].filter((id) => id !== app));
      setStack([app]);
      setHidden(false);
      return;
    }
    setStack((prev) => bringToFront(prev, app));
    setMinimized((prev) =>
      prev.includes(app) ? prev.filter((id) => id !== app) : prev,
    );
  }
  function close(app: AppId, minimize = false) {
    if (tileZoom === app) {
      setTileZoom(undefined);
    }
    setStack((prev) => prev.filter((id) => id !== app));
    if (minimize) {
      setMinimized((prev) => bringToFront(prev, app));
    } else {
      setMaximized((prev) => prev.filter((id) => id !== app));
      setPositions((prev) => ({ ...prev, [app]: undefined }));
    }
  }
  function maximize(app: AppId) {
    if (tiled) {
      setTileZoom((current) => (current === app ? undefined : app));
      return;
    }
    setMaximized((prev) =>
      prev.includes(app) ? prev.filter((id) => id !== app) : [...prev, app],
    );
  }
  function place(app: AppId, box: Bounds) {
    setPositions((prev) => ({ ...prev, [app]: box }));
  }
  function toggleTiles() {
    setTileZoom(undefined);
    setTiled((current) => !current);
  }
  function reset() {
    setTileZoom(undefined);
    setTiled(false);
    setPositions({});
    setMaximized([]);
  }
  return {
    stack,
    minimized,
    maximized: tiled ? (tileZoom ? [tileZoom] : []) : maximized,
    positions,
    hidden,
    active,
    unread,
    open,
    close,
    maximize,
    place,
    reset,
    tiled,
    toggleTiles,
    showDesktop: () => setHidden((current) => !current && stack.length > 0),
  };
}
