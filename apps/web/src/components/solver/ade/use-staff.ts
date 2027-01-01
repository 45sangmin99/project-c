import type { WorkspaceStaff } from '@project-c/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import type { PracticeLink } from '../practice/use-practice-link';
import { countTheirs, groupTalks, type Talk } from './staff';

const readSchema = z.record(z.string(), z.number());

function restore(key: string): Readonly<Record<string, number>> {
  try {
    return readSchema.parse(JSON.parse(localStorage.getItem(key) ?? '{}'));
  } catch {
    return {};
  }
}

/** 담당자와의 대화를 사람마다 나누고, 화면에 보이는 대화는 읽은 것으로 한다. */
export function useStaff(
  attemptId: string | undefined,
  staff: readonly WorkspaceStaff[],
  { current }: PracticeLink,
  /** 지금 화면에 열려 보이는 대화 */
  shown: string | null,
): readonly Talk[] {
  const key = attemptId && 'sphinx.studio.read.' + attemptId;
  const [read, setRead] = useState<Readonly<Record<string, number>>>(() =>
    key ? restore(key) : {},
  );
  const { history, staff: live } = current;
  const talks = useMemo(
    () =>
      groupTalks(
        staff,
        [
          ...history.filter(({ role }) => role === 'staff' || role === 'me'),
          ...live,
        ],
        read,
      ),
    [staff, history, live, read],
  );
  const mark = useCallback(
    (person: string, count: number) =>
      setRead((all) => {
        if (all[person] === count) {
          return all;
        }
        const next = { ...all, [person]: count };
        if (key) localStorage.setItem(key, JSON.stringify(next));
        return next;
      }),
    [key],
  );
  useEffect(() => {
    const talk = talks.find(({ person }) => person.id === shown);
    if (!talk) {
      return;
    }
    const see = () => {
      if (document.visibilityState === 'visible') {
        mark(talk.person.id, countTheirs(talk.lines));
      }
    };
    see();
    document.addEventListener('visibilitychange', see);
    return () => document.removeEventListener('visibilitychange', see);
  }, [talks, shown, mark]);
  return talks;
}
