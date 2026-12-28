'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

// 랜딩에서만 푸터를 숨기고 정책 링크 설정은 서버에서 읽는다.
export function FooterSlot({ children }: { readonly children: ReactNode }) {
  return usePathname() === '/' ? null : children;
}
