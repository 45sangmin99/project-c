import { useState } from 'react';
import { AppIcon, APPS } from './icons';
import type { AssistantId, DockId } from './icons';
import { moveApp } from './preferences';
import type { useDesktop } from './windows';
import styles from './desktop.module.css';

type DockProps = {
  desktop: ReturnType<typeof useDesktop>;
  onAttach: (file: string, id: AssistantId) => void;
};
export function Dock({ desktop, onAttach }: DockProps) {
  const {
    preferences: { pinned },
    configure,
    open,
    stack,
  } = desktop;
  const [dragged, setDragged] = useState<DockId | null>(null);
  const [target, setTarget] = useState<DockId | null>(null);

  function clearDrag() {
    setDragged(null);
    setTarget(null);
  }
  return (
    <nav
      aria-label="Dock"
      className={styles.dock}
      onDragLeave={(event) => {
        if (!(
          event.relatedTarget instanceof Node &&
          event.currentTarget.contains(event.relatedTarget)
        )) {
          setTarget(null);
        }
      }}
    >
      {pinned.map((id, index) => (
        <button
          key={id}
          aria-label={APPS[id]}
          draggable
          data-running={stack.some((win) => win.id === id)}
          data-dragging={dragged === id}
          data-target={id === target && id !== dragged}
          onClick={() => open(id)}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('application/x-dock-app', id);
            setDragged(id);
          }}
          onDragEnd={clearDrag}
          onDragOver={(event) => {
            if (
              dragged ||
              ((id === 'agent' || id === 'claude') &&
                event.dataTransfer.types.includes('text/plain'))
            ) {
              event.preventDefault();
              event.dataTransfer.dropEffect = dragged ? 'move' : 'copy';
              setTarget(id);
            } else {
              setTarget(null);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (dragged) {
              configure({ pinned: moveApp(pinned, dragged, index) });
            } else if (id === 'agent' || id === 'claude') {
              onAttach(event.dataTransfer.getData('text/plain'), id);
            }
            clearDrag();
          }}
        >
          <span>{APPS[id]}</span>
          <AppIcon id={id} />
        </button>
      ))}
      <button
        aria-label={APPS.settings}
        data-running={stack.some((win) => win.id === 'settings')}
        onClick={() => open('settings')}
      >
        <span>{APPS.settings}</span>
        <AppIcon id="settings" />
      </button>
    </nav>
  );
}
