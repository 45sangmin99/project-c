'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ButtonLink } from '../../ui/button';
import { onLocked } from './reviewer-lock';

interface ReviewerGateProps {
  /** 담당자에게만 보여 줄 칸. 담당자인지는 화면을 만들 때와 기록을 읽을 때 서버가 확인한다. */
  readonly children: ReactNode;
}

/** 보고 있는 동안 로그인이 풀리면 감독 기록을 치우고 다시 로그인하게 한다. */
export function ReviewerGate({ children }: ReviewerGateProps) {
  const pathname = usePathname();
  const [isLocked, setIsLocked] = useState(false);
  useEffect(() => onLocked(() => setIsLocked(true)), []);

  if (!isLocked) {
    return children;
  }
  return (
    <section
      aria-labelledby="reviewer-gate"
      className="mt-13 border-t border-line pt-9"
    >
      <h2 id="reviewer-gate" className="title-dialog">
        로그인이 풀렸습니다
      </h2>
      <p role="status" className="text-chat mt-3.5 mb-4">
        다시 로그인하면 이 화면으로 돌아옵니다.
      </p>
      <ButtonLink
        href={`/login?${new URLSearchParams({ next: pathname })}`}
        variant="primary"
      >
        로그인
      </ButtonLink>
    </section>
  );
}
