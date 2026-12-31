'use client';

import { useEffect, useRef, useState } from 'react';
import {
  correctGoal,
  goalReplySchema,
  goalSchema,
  type Goal,
  type Surface,
  surfaceSchema,
} from './home-schema';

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

export function useHome(owner: string) {
  const goalKey = 'sphinx:home:trail:' + owner + ':goal';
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
  const [error, setError] = useState('');
  const [retryIndex, setRetry] = useState(0);
  const requests = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    requests.current = controller;
    void request({ action: 'home' }, controller.signal)
      .then((data) => {
        const loaded = surfaceSchema.parse(data);
        if (controller.signal.aborted) return;
        try {
          const { data: stored } = goalSchema.safeParse(
            JSON.parse(localStorage.getItem(goalKey) ?? 'null'),
          );
          setGoal(stored && correctGoal(stored));
        } catch {
          setGoal(undefined);
        }
        setSurface(loaded);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('홈을 불러오지 못했어요.');
      });
    return () => controller.abort();
  }, [retryIndex, goalKey]);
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
    error,
    retry,
  };
}
