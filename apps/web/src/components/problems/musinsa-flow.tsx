'use client';

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from './musinsa-flow.module.css';

const path = '/problems/musinsa';
const flow = '/musinsa-flow/index.html';
const OpenFlow = createContext<{
  open?: () => void;
  resultHref: string;
} | null>(null);

export function useMusinsaResult() {
  return useContext(OpenFlow)?.resultHref;
}

/** 새 탭과 직접 접속은 기존 문제 상세 주소를 유지한다. */
export function useProblemNavigation(href: string) {
  const open = useContext(OpenFlow)?.open;
  if (href !== path || !open) return undefined;
  return (event: { preventDefault(): void }) => {
    event.preventDefault();
    open();
  };
}

export function ProblemLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'onNavigate'> & {
  readonly href: string;
}) {
  const onNavigate = useProblemNavigation(href);
  return <Link {...props} href={href} onNavigate={onNavigate} />;
}

export function MusinsaFlow({
  children,
  resultHref,
  enableModal,
}: {
  readonly enableModal: boolean;
  readonly children: ReactNode;
  readonly resultHref: string;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    function receive(event: MessageEvent<unknown>) {
      if (
        event.origin !== location.origin ||
        event.source !== frame.current?.contentWindow ||
        !dialog.current?.open
      ) {
        return;
      }
      switch (event.data) {
        case 'pause':
          // 임시 퇴장 시 작업 내용과 타이머를 유지한다.
          dialog.current.close();
          break;
        case 'close':
          dialog.current.close();
          setLoaded(false);
          break;
        case 'report':
          router.push(resultHref);
          break;
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [loaded, resultHref, router]);

  function open() {
    setLoaded(true);
    dialog.current?.showModal();
    frame.current?.focus();
  }

  if (!enableModal) {
    return (
      <OpenFlow.Provider value={{ resultHref }}>{children}</OpenFlow.Provider>
    );
  }
  return (
    <OpenFlow.Provider value={{ open, resultHref }}>
      {children}
      <dialog
        ref={dialog}
        className={styles.flow}
        aria-label="무신사 응시"
        onCancel={(event) => event.preventDefault()}
      >
        {loaded && (
          <iframe ref={frame} src={flow} title="무신사 응시 설정 및 풀이" />
        )}
      </dialog>
    </OpenFlow.Provider>
  );
}
