import { ChevronUp } from 'lucide-react';
import { useRef, useState, useSyncExternalStore } from 'react';
import { IntroStory } from './intro-story';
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
  const [started, setStarted] = useState(false);
  const swipe = useRef<{ id: number; y: number } | null>(null);

  if (started) return <IntroStory onFinish={onFinish} />;
  return (
    <SpinxIntro>
      <div className="yl fixed inset-x-0 top-0 isolate h-dvh overflow-clip bg-ink">
        <div className="absolute inset-0 -z-10 overflow-clip">
          <div className="yl-tide size-full" />
        </div>
        <button
          type="button"
          className="yl-lock absolute inset-0 flex flex-col items-center justify-between text-on-fill"
          onClick={() => setStarted(true)}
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
              setStarted(true);
          }}
          onWheel={(event) => {
            if (event.deltaY > 15) setStarted(true);
          }}
        >
          <Clock />
          <span className="intro-start">
            <ChevronUp size={24} aria-hidden="true" />
            <strong>8초 체험 시작하기</strong>
            <span>클릭하거나 위로 밀어 시작하세요</span>
          </span>
        </button>
      </div>
    </SpinxIntro>
  );
}
