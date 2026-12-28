'use client';

import { ArrowRight } from 'lucide-react';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import './intro.css';

const Intro = dynamic(() => import('./intro'), { ssr: false });
const STORAGE_KEY = 'sphinx:home-intro-seen';
let seen = false;
const changes = new EventTarget();

function subscribe(update: () => void) {
  window.addEventListener('hashchange', update);
  changes.addEventListener('finish', update);
  return () => {
    window.removeEventListener('hashchange', update);
    changes.removeEventListener('finish', update);
  };
}

function shouldShowIntro() {
  if (location.hash) return location.hash === '#intro';
  try {
    return !seen && sessionStorage.getItem(STORAGE_KEY) !== '1';
  } catch {
    return !seen;
  }
}

function finish() {
  seen = true;
  try {
    sessionStorage.setItem(STORAGE_KEY, '1');
  } catch {
    // 저장소를 차단한 브라우저에서는 현재 문서에서만 기억한다.
  }
  if (location.hash === '#intro') {
    history.replaceState(
      history.state,
      '',
      location.pathname + location.search,
    );
  }
  changes.dispatchEvent(new Event('finish'));
}

export function HomeIntro() {
  const show = useSyncExternalStore(subscribe, shouldShowIntro, () => null);
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    element.focus({ preventScroll: true });
    return () => element.close();
  }, [show]);

  const leave = useCallback(() => {
    const element = dialog.current;
    if (!element || element.dataset.leaving) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    element.dataset.leaving = 'true';
    const fade = element.animate([{ opacity: 1 }, { opacity: 0 }], {
      delay: 130,
      duration: 430,
      easing: 'ease-in-out',
      fill: 'forwards',
    });
    fade.onfinish = () => {
      if (element.open) finish();
    };
  }, []);

  if (show === null)
    return <div className="intro-pending" aria-hidden="true" />;
  if (!show) return null;
  return (
    <dialog
      className="sphinx-intro"
      aria-label="Sphinx 시작 안내"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
    >
      <Intro onFinish={leave} />
      <button
        type="button"
        className="intro-skip"
        onClick={leave}
        aria-keyshortcuts="Escape"
      >
        건너뛰기 <ArrowRight size={16} aria-hidden="true" />
      </button>
    </dialog>
  );
}
