import {
  type WorkspaceInput,
  type WorkspaceNote,
  workspaceNotes,
} from '@project-c/contracts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { z } from 'zod';

const SAVE_DELAY_MS = 600;

const stateSchema = z.object({
  type: z.literal('session.state'),
  features: z.array(z.string()).default([]),
  notes: workspaceNotes.nullish().catch(null),
});

function restore(key: string): readonly WorkspaceNote[] {
  try {
    return workspaceNotes.parse(JSON.parse(localStorage.getItem(key) ?? '[]'));
  } catch {
    return [];
  }
}

export interface Notes {
  readonly items: readonly WorkspaceNote[];
  readonly add: (text: string, source?: string) => void;
  readonly edit: (id: string, text: string) => void;
  readonly remove: (id: string) => void;
  readonly receive: (packet: unknown) => void;
}

/**
 * 확인한 내용. 작업 공간에 저장해 다른 컴퓨터에서 이어 풀어도 남는다.
 * 저장하지 못하는 예전 작업 공간에서는 이 브라우저에만 남는다.
 */
export function useNotes(
  attemptId: string | undefined,
  send: (message: WorkspaceInput) => boolean,
): Notes {
  const key = attemptId && 'sphinx.studio.notes.' + attemptId;
  const [items, setItems] = useState<readonly WorkspaceNote[]>(() =>
    key ? restore(key) : [],
  );
  const latest = useRef(items);
  const canSave = useRef(false);
  // 아직 서버에 보내지 못한 것이 있으면 서버의 것으로 덮지 않는다.
  const isChanged = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (
      canSave.current &&
      isChanged.current &&
      send({ type: 'notes.save', data: { items: [...latest.current] } })
    ) {
      isChanged.current = false;
    }
  }, [send]);
  useEffect(() => {
    // 탭을 닫거나 다른 창으로 가면 기다리지 않고 저장한다.
    const leave = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', leave);
    return () => {
      document.removeEventListener('visibilitychange', leave);
      flush();
    };
  }, [flush]);
  const show = useCallback(
    (next: readonly WorkspaceNote[]) => {
      latest.current = next;
      setItems(next);
      if (key) localStorage.setItem(key, JSON.stringify(next));
    },
    [key],
  );
  const change = useCallback(
    (next: readonly WorkspaceNote[]) => {
      show(next);
      isChanged.current = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    },
    [show, flush],
  );
  const receive = useCallback(
    (packet: unknown) => {
      const parsed = stateSchema.safeParse(packet);
      if (!parsed.success) {
        return;
      }
      const { features, notes } = parsed.data;
      canSave.current = features.includes('notes');
      if (!canSave.current) {
        return;
      }
      if (notes && !isChanged.current) {
        show(notes);
        return;
      }
      // 서버에 없으면 이 브라우저에 있던 것을 올린다.
      isChanged.current ||= latest.current.length > 0;
      flush();
    },
    [show, flush],
  );
  return useMemo(
    () => ({
      items,
      receive,
      add: (text, source) =>
        change([...latest.current, { id: crypto.randomUUID(), text, source }]),
      edit: (id, text) =>
        change(
          latest.current.map((note) =>
            note.id === id ? { ...note, text } : note,
          ),
        ),
      remove: (id) => change(latest.current.filter((note) => note.id !== id)),
    }),
    [items, receive, change],
  );
}
