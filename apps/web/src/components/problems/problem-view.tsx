'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

type View = 'table' | 'grid';
const ProblemView = createContext<{
  readonly view: View;
  readonly setView: (view: View) => void;
} | null>(null);

/** 새 검색이나 내 홈 이동으로 목록이 다시 열려도 선택한 보기 방식은 유지한다. */
export function ProblemViewProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const [view, setView] = useState<View>('table');
  return <ProblemView value={{ view, setView }}>{children}</ProblemView>;
}

export function useProblemView() {
  const context = useContext(ProblemView);
  if (!context) {
    throw new Error('문제 목록은 ProblemViewProvider 안에서 사용하세요.');
  }
  return context;
}
