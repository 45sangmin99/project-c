'use client';

import { useEffect, useRef, useState } from 'react';
import {
  goalSchema,
  type Goal,
  workspaceResponseSchema,
  windowTitles,
  type Interaction,
  type Surface,
  type WindowChange,
} from './home-schema';
import { startRuntime } from './home-surface';
import {
  arrange,
  fit,
  saveWindows,
  restoreWindows,
  type Pane,
} from './workspace';

const positions = {
  'top-left': '왼쪽 위',
  top: '위쪽',
  'top-right': '오른쪽 위',
  left: '왼쪽',
  center: '가운데',
  right: '오른쪽',
  'bottom-left': '왼쪽 아래',
  bottom: '아래쪽',
  'bottom-right': '오른쪽 아래',
};
function describe(changes: WindowChange[], before: Pane[], after: Pane[]) {
  const change = changes[0];
  if (changes.length > 1) {
    const names = changes.map((c) =>
      c.target === 'active' ? before.at(-1)?.title : windowTitles[c.target],
    );
    return [...new Set(names)].join(', ') + ' 창을 정리했어요.';
  }
  const kind = change.target === 'active' ? before.at(-1)?.kind : change.target;
  const last = before.find((w) => w.kind === kind);
  const pane = after.find((w) => w.kind === kind);
  if (change.action === 'close')
    return last ? last.title + ' 창을 닫았어요.' : '이미 닫힌 창이에요.';
  if (!pane) return '먼저 조작할 창을 열어 주세요.';
  const location = change.position ? positions[change.position] + '에 ' : '';
  const length =
    change.size || change.width || change.height
      ? ' (' + pane.box.width + ' × ' + pane.box.height + ')'
      : '';
  const verb = !last
    ? '열었어요.'
    : change.position ||
        change.dx ||
        change.dy ||
        change.x !== undefined ||
        change.y !== undefined
      ? '옮겼어요.'
      : length
        ? '조절했어요.'
        : change.action === 'focus'
          ? '앞으로 가져왔어요.'
          : '표시했어요.';
  return pane.title + ' 창을 ' + location + verb + length;
}

async function request(body: unknown, signal: AbortSignal) {
  const response = await fetch('/api/home-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return workspaceResponseSchema.parse(await response.json());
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
  const [turns, setTurns] = useState<{ question: string; reply: string }[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [currentQuestion, setQuestion] = useState('');
  const [error, setError] = useState('');
  const [retryIndex, setRetry] = useState(0);
  const desktop = useRef<HTMLDivElement>(null);
  const runtime = useRef<ReturnType<typeof startRuntime> | null>(null);
  const requests = useRef<AbortController | null>(null);
  const windows = useRef<Pane[]>([]);

  function bounds() {
    return {
      width: desktop.current?.clientWidth ?? 0,
      height: desktop.current?.clientHeight ?? 0,
    };
  }
  function commit(items: Pane[]) {
    windows.current = items;
    setPanes(items);
  }
  function visible() {
    const area = bounds();
    return windows.current.map((w) => ({ ...w, box: fit(w.box, area) }));
  }
  function patch(kind: Pane['kind'], changes: Partial<Pane>) {
    commit(
      windows.current.map((w) => (w.kind === kind ? { ...w, ...changes } : w)),
    );
  }
  function apply(change: WindowChange) {
    if (
      change.action === 'focus' &&
      change.target === windows.current.at(-1)?.kind
    )
      return;
    commit(arrange(windows.current, bounds(), [change]));
  }
  useEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    void request({ action: 'home' }, controller.signal)
      .then((app) => {
        if (controller.signal.aborted) return;
        let restored: Pane[] | undefined;
        try {
          restored = restoreWindows(sessionStorage.getItem(storageKey));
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
        commit(restored ?? []);
        setSurface(app);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('홈을 불러오지 못했어요.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      runtime.current?.close();
      runtime.current = null;
    };
  }, [storageKey, retryIndex, goalKey]);
  useEffect(() => {
    if (!surface) return;
    try {
      sessionStorage.setItem(storageKey, saveWindows(panes));
    } catch {
      /* 저장소가 없어도 현재 배치는 유지한다. */
    }
  }, [storageKey, panes, surface]);

  async function interact(pane: Pane, event: Interaction) {
    if (!pane.running || !runtime.current) return;
    try {
      const { app, state } = pane.running;
      const running = await runtime.current.execute({ app, state, event });
      if (
        windows.current.find((w) => w.kind === pane.kind)?.running ===
        pane.running
      )
        patch(pane.kind, { running });
    } catch {
      setError('이 동작을 실행하지 못했어요.');
    }
  }
  async function ask(question: string) {
    const text = question.trim();
    const controller = requests.current;
    if (!controller || !text || isLoading || !surface) return;
    setQuestion(text);
    setLoading(true);
    setError('');
    const { signal } = controller;
    const initial = visible();
    const previous = initial.find((w) => w.kind === 'custom')?.running;
    try {
      const app = await request(
        {
          question: text,
          history: turns.slice(-4).map((t) => t.question),
          windows: initial.map(({ kind, title, date, box, query, role }) => ({
            kind,
            title,
            date,
            box,
            query,
            role,
          })),
          desktop: bounds(),
          previous: previous?.app.program,
        },
        signal,
      );
      if (signal.aborted) return;
      let custom;
      if (app.program && app.title) {
        runtime.current ??= startRuntime();
        const edit = app.changes.some(
          (c) => c.target === 'custom' && c.action === 'update',
        );
        const running = await runtime.current.execute({
          app,
          state: edit && previous ? previous.state : {},
        });
        custom = { title: app.title, running };
      }
      if (signal.aborted) return;
      const before = visible();
      // 응답을 기다리는 사이 포커스가 달라져도 요청 당시의 창을 조작한다.
      const changes = app.changes.map((c) =>
        c.target === 'active'
          ? { ...c, target: initial.at(-1)?.kind ?? c.target }
          : c,
      );
      if (app.goal) updateGoal(app.goal);
      const next = arrange(before, bounds(), changes, custom);
      commit(next);
      setSurface(app);
      if (window.matchMedia('(max-width:1040px)').matches)
        requestAnimationFrame(() =>
          desktop.current?.scrollIntoView({ block: 'nearest' }),
        );
      setTurns((list) => [
        ...list,
        {
          question: text,
          reply: app.goal
            ? [app.goal.company, app.goal.role].filter(Boolean).join(' ') +
              ' 준비를 내 홈에 반영했어요.'
            : describe(changes, before, next),
        },
      ]);
      setQuestion('');
    } catch (reason) {
      if (signal.aborted) return;
      const status = reason instanceof Error ? reason.message : '';
      setError(
        status === '401'
          ? '로그인이 만료됐어요. 다시 로그인해 주세요.'
          : status === '429'
            ? '잠시 후 다시 시도해 주세요.'
            : '요청을 처리하지 못했어요. 기존 창은 그대로 두었어요.',
      );
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }
  function retry() {
    if (currentQuestion) {
      void ask(currentQuestion);
      return;
    }
    setError('');
    if (!surface) {
      setLoading(true);
      setRetry((i) => i + 1);
    }
  }
  return {
    goal,
    updateGoal,
    surface,
    panes,
    desktop,
    turns,
    currentQuestion,
    isLoading,
    error,
    setError,
    ask,
    retry,
    patch,
    apply,
    interact,
  };
}
