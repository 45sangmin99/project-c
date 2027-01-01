'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export function FooterSlot({
  children,
  footer,
  assistant,
}: {
  readonly children: ReactNode;
  readonly footer: ReactNode;
  readonly assistant: ReactNode;
}) {
  const path = usePathname();
  if (
    path === '/' ||
    path === '/home' ||
    path.startsWith('/home/') ||
    /^\/problems(?:\/[^/]+)?$/.test(path)
  ) {
    return children;
  }

  const content = (
    <>
      {children}
      {assistant}
      {footer}
    </>
  );
  return /^\/problems\/[^/]+\/result$/.test(path) ? (
    <div data-result-shell="" className="contents">
      {content}
    </div>
  ) : (
    content
  );
}
