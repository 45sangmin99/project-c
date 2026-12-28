import { ChevronUp } from 'lucide-react';
import { useRef, useSyncExternalStore } from 'react';
import { SpinxIntro } from './spinx-intro';

const MINUTE = 60_000;

function observeMinute(update: () => void) {
  let timer: number;
  function tick() {
    window.clearTimeout(timer);
    update();
    timer = window.setTimeout(tick, MINUTE - (Date.now() % MINUTE));
  }
  tick();
  document.addEventListener('visibilitychange', tick);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', tick);
  };
}

function Clock() {
  const minute = useSyncExternalStore(
    observeMinute,
    () => Math.floor(Date.now() / MINUTE),
    () => null,
  );
  if (minute === null) return null;
  const now = new Date(minute * MINUTE);

  const time = now.getHours() + ':' + String(now.getMinutes()).padStart(2, '0');

  return (
    <time className="yl-clock text-center" dateTime={now.toISOString()}>
      {now.toLocaleDateString('ko-KR', {
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      })}
      <span className="block tabular-nums">{time}</span>
    </time>
  );
}

export default function Intro({ onFinish }: { readonly onFinish: () => void }) {
  const swipe = useRef<{ id: number; y: number } | null>(null);

  return (
    <SpinxIntro>
      <div className="yl fixed inset-x-0 top-0 isolate h-dvh overflow-clip bg-ink">
        <div className="absolute inset-0 -z-10 overflow-clip">
          <div className="yl-tide size-full" />
        </div>
        <button
          type="button"
          className="yl-lock absolute inset-0 flex flex-col items-center justify-between text-on-fill"
          onClick={onFinish}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            swipe.current = { id: event.pointerId, y: event.clientY };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            swipe.current = null;
          }}
          onPointerUp={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (start?.id === event.pointerId && start.y - event.clientY >= 44)
              onFinish();
          }}
          onWheel={(event) => {
            if (event.deltaY > 15) onFinish();
          }}
        >
          <Clock />
          <span className="intro-start">
            <ChevronUp size={24} aria-hidden="true" />
            <strong>Sphinx 시작하기</strong>
            <span>클릭하거나 위로 밀어 시작하세요</span>
          </span>
        </button>
      </div>
    </SpinxIntro>
  );
}
