'use client';

import { createContext, useContext, type ReactNode } from 'react';

const GuestView = createContext(false);

export function GuestProvider({
  guest,
  children,
}: {
  readonly guest: boolean;
  readonly children: ReactNode;
}) {
  return <GuestView value={guest}>{children}</GuestView>;
}

export function useGuestView(): boolean {
  return useContext(GuestView);
}

export function MemberOnly({ children }: { readonly children: ReactNode }) {
  return useGuestView() ? null : children;
}
