'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { INITIAL_WORK, loadWork, saveWork } from './session';
import type { Work } from './session';

function useSessionState() {
  const [work, setWork] = useState<Work>(INITIAL_WORK);
  const [isReady, setIsReady] = useState(false);
  const [canSave, setCanSave] = useState(true);

  useEffect(() => {
    try {
      setWork(loadWork());
    } catch {
      setCanSave(false);
    }
    setIsReady(true);
  }, []);

  const persist = useCallback(
    (snapshot: Work) => {
      if (!canSave) {
        return;
      }
      try {
        saveWork(snapshot);
      } catch {
        setCanSave(false);
      }
    },
    [canSave],
  );

  return { work, setWork, isReady, canSave, persist };
}

// 브라우저 저장이 막혀도 작업창과 분석 페이지 사이에서 제출물을 유지한다.
const WorkContext = createContext<ReturnType<typeof useSessionState> | null>(
  null,
);

export function WorkSession({ children }: { children: ReactNode }) {
  const session = useSessionState();
  return (
    <WorkContext.Provider value={session}>{children}</WorkContext.Provider>
  );
}

export function useWork(): ReturnType<typeof useSessionState> {
  const session = useContext(WorkContext);
  if (!session) {
    throw new Error('작업 세션을 찾을 수 없습니다.');
  }
  return session;
}
