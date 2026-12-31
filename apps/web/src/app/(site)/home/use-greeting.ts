import type { GreetingReply } from '@project-c/contracts';
import { useEffect, useState } from 'react';
import { fetchGreeting } from '@/components/assistant/api';
import type { Goal } from './home-schema';

const QUIET: GreetingReply = {
  kind: 'none',
  text: '무엇을 도와드릴까요?',
  problem: null,
  start: null,
  link: null,
  jobs: [],
  canChange: false,
};

interface GreetingOptions {
  readonly owner: string;
  /** 한국 날짜. 홈을 불러오기 전이면 없다. */
  readonly today: string | undefined;
  readonly goal: Goal | undefined;
  /** 대화를 시작했으면 먼저 말을 걸지 않는다. */
  readonly isTalking: boolean;
}

/** 묻지 않아도 도우미가 먼저 건네는 말. 거절한 날에는 권하지 않는다. */
export function useGreeting({
  owner,
  today,
  goal,
  isTalking,
}: GreetingOptions) {
  const quietKey = `sphinx:home:quiet:${owner}`;
  const goalText = JSON.stringify(goal ?? null);
  const [greeting, setGreeting] = useState<GreetingReply | null>(null);
  // 목표가 바뀌면 넘긴 문제도 새로 센다.
  const [skipped, setSkipped] = useState({
    goalText,
    ids: [] as readonly string[],
  });
  const excluded = skipped.goalText === goalText ? skipped.ids.join() : '';

  useEffect(() => {
    if (!today || isTalking) {
      return;
    }
    const request = new AbortController();
    void load(request.signal).then((next) => {
      if (!request.signal.aborted) {
        setGreeting(next);
      }
    });
    return () => request.abort();

    async function load(signal: AbortSignal): Promise<GreetingReply> {
      try {
        if (localStorage.getItem(quietKey) === today) {
          return QUIET;
        }
      } catch {
        /* 저장소가 막혀도 말은 건넨다. */
      }
      try {
        return await fetchGreeting(
          {
            goal: JSON.parse(goalText) as Goal | null,
            excluded: excluded ? excluded.split(',') : [],
          },
          signal,
        );
      } catch {
        // 추천을 받지 못해도 대화는 할 수 있다.
        return QUIET;
      }
    }
  }, [quietKey, today, goalText, excluded, isTalking]);

  function skip(problemId: string): void {
    const ids = excluded ? excluded.split(',') : [];
    // 서버는 스무 개까지 받는다.
    setSkipped({ goalText, ids: [...ids, problemId].slice(-20) });
  }

  function stayQuiet(): void {
    try {
      if (today) {
        localStorage.setItem(quietKey, today);
      }
    } catch {
      /* 저장하지 못하면 다음에 다시 권한다. */
    }
  }

  return { greeting, skip, stayQuiet };
}
