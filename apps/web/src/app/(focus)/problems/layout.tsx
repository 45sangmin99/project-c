'use client';

import type { ReactNode } from 'react';
import { useAccountStatus } from '@/components/account/use-account-status';

/** 문제 풀이 중에는 개인 메뉴가 없으므로 이 레이아웃이 출석 기록을 이어 간다. */
export default function ProblemLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  useAccountStatus(true);
  return children;
}
