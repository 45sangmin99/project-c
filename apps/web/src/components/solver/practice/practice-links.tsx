'use client';

import Link from 'next/link';
import {
  createContext,
  useContext,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { PracticeEntry, type PracticeEntryProps } from './practice-entry';

const EntryContext = createContext<{
  readonly href: string;
  readonly open: () => void;
} | null>(null);

/** 목록의 보기 방식과 홈 대화를 유지한 채 응시 안내를 연다. */
export function PracticeLinks({
  entry,
  children,
}: {
  readonly entry: Required<Pick<PracticeEntryProps, 'guide' | 'workspace'>> &
    PracticeEntryProps;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <EntryContext
      value={{
        href: '/problems/' + entry.problemId,
        open: () => setOpen(true),
      }}
    >
      {children}
      {open && <PracticeEntry {...entry} onDismiss={() => setOpen(false)} />}
    </EntryContext>
  );
}

/** 새 탭, 이어 풀기, 제출 기록은 해당 주소로 그대로 이동한다. */
export function usePracticeNavigation(href: string) {
  const entry = useContext(EntryContext);
  if (!entry || entry.href !== href) return undefined;
  return (event: { preventDefault(): void }) => {
    event.preventDefault();
    entry.open();
  };
}

export function PracticeLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & {
  readonly href: string;
}) {
  const onNavigate = usePracticeNavigation(href);
  return <Link {...props} href={href} onNavigate={onNavigate} />;
}
