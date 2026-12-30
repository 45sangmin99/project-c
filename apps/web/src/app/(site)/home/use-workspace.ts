'use client';

import { useEffect, useRef, useState } from 'react';
import {
  goalReplySchema,
  goalSchema,
  type Goal,
  type Pane,
  type Surface,
  surfaceSchema,
} from './home-schema';
import { openPane, restorePanes } from './workspace';

async function request(
  body: { action: 'home' } | { question: string },
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch('/api/home-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

export function useWorkspace(owner: string) {
  const storageKey = 'sphinx:home:trail:' + owner;
  const goalKey = storageKey + ':goal';
  const [goal, setGoal] = useState<Goal>();
  function updateGoal(value?: Goal) {
    setGoal(value);
    try {
      if (value) localStorage.setItem(goalKey, JSON.stringify(value));
      else localStorage.removeItem(goalKey);
    } catch {
      /* 저장소가 차단돼도 현재 탭에서는 동작한다. */
    }
  }
  const [surface, setSurface] = useState<Surface>();
  const [panes, setPanes] = useState<Pane[]>([]);
  const [error, setError] = useState('');
  const [retryIndex, setRetry] = useState(0);
  const desktop = useRef<HTMLDivElement>(null);
  const requests = useRef<AbortController | null>(null);

  function patch(kind: Pane['kind'], changes: Partial<Pane>) {
    setPanes((list) =>
      list.map((p) => (p.kind === kind ? { ...p, ...changes } : p)),
    );
  }
  function open(kind: Pane['kind'], date?: string) {
    const area = {
      width: desktop.current?.clientWidth ?? 0,
      height: desktop.current?.clientHeight ?? 0,
    };
    setPanes((list) => openPane(list, area, kind, date));
  }
  function focus(kind: Pane['kind']) {
    setPanes((list) => {
      const pane = list.find((p) => p.kind === kind);
      return !pane || pane === list.at(-1)
        ? list
        : [...list.filter((p) => p !== pane), pane];
    });
  }
  function close(kind: Pane['kind']) {
    setPanes((list) => list.filter((p) => p.kind !== kind));
  }
  useEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    void request({ action: 'home' }, controller.signal)
      .then((data) => {
        const loaded = surfaceSchema.parse(data);
        if (controller.signal.aborted) return;
        try {
          setPanes(restorePanes(sessionStorage.getItem(storageKey)));
        } catch {
          /* 비공개 브라우징 */
        }
        try {
          setGoal(
            goalSchema.safeParse(
              JSON.parse(localStorage.getItem(goalKey) ?? 'null'),
            ).data,
          );
        } catch {
          setGoal(undefined);
        }
        setSurface(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('홈을 불러오지 못했어요.');
      });
    return () => controller.abort();
  }, [storageKey, retryIndex, goalKey]);
  useEffect(() => {
    if (!surface) return;
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(panes));
    } catch {
      /* 저장소가 없어도 현재 배치는 유지한다. */
    }
  }, [storageKey, panes, surface]);

  /** 준비 중인 기업이나 직무를 밝힌 말이면 목표를 바꾸고 돌려준다. */
  async function detectGoal(question: string): Promise<Goal | null> {
    const signal = requests.current?.signal;
    if (!signal) return null;
    try {
      const { goal: found } = goalReplySchema.parse(
        await request({ question }, signal),
      );
      if (found && !signal.aborted) updateGoal(found);
      return found;
    } catch {
      // 목표를 알아듣지 못해도 도우미의 답은 보여 준다.
      return null;
    }
  }
  function retry() {
    setError('');
    setRetry((i) => i + 1);
  }
  return {
    goal,
    updateGoal,
    detectGoal,
    surface,
    panes,
    desktop,
    error,
    retry,
    patch,
    open,
    focus,
    close,
  };
}
