'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

// 홈은 페이지에서 직접 푸터 위치를 정한다.
export function FooterSlot({ children }: { readonly children: ReactNode }) {
  const path = usePathname();
  return path === '/' || path === '/home' ? null : children;
}
