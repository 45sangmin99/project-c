'use client';
import {
  Surface,
  useDesktopMotion,
} from '@/components/solver/mac-desktop/surface';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { useState, useRef, useSyncExternalStore } from 'react';
import type { Wallpaper } from './wallpaper';
import { Stage } from './stage';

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

function LockScreen({
  reduced,
  onUnlock,
}: {
  readonly reduced: boolean;
  readonly onUnlock: (name: string) => void;
}) {
  const [input, setInput] = useState('');
  const name = input.trim();
  const composing = useRef(false);
  const present = useIsPresent();

  return (
    <motion.div
      className="yl-lock absolute inset-0 flex flex-col items-center overflow-y-auto px-5 text-on-fill"
      inert={!present}
      exit={{ opacity: 0, y: reduced ? 0 : -10 }}
      transition={{ duration: reduced ? 0.12 : 0.32, ease: 'easeOut' }}
    >
      <Clock />
      <form
        className="yl-entry mt-auto flex shrink-0 items-center gap-1 py-1 pr-1 pl-4"
        autoComplete="off"
        onSubmit={(event) => {
          event.preventDefault();
          if (present && name && !composing.current) onUnlock(name);
        }}
      >
        <input
          autoFocus
          aria-label="이름 또는 닉네임"
          placeholder="이름 또는 닉네임"
          className="min-w-0 flex-1"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          maxLength={14}
          enterKeyHint="go"
          spellCheck={false}
          required
        />
        <button
          type="submit"
          aria-label="잠금 해제"
          className="grid size-9 shrink-0 place-items-center rounded-round bg-on-fill text-ink"
          disabled={!name}
        >
          <ArrowRight size={20} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </form>
    </motion.div>
  );
}

export function Experience({ wallpaper }: { readonly wallpaper: Wallpaper }) {
  const reduced = useDesktopMotion();
  const [name, setName] = useState('');
  return (
    <Surface
      className="yl"
      reduced={reduced}
      wallpaper={wallpaper}
      locked={!name}
    >
      <h1 className="visually-hidden">AI 업무 체험</h1>
      {name && <Stage name={name} reduced={reduced} />}
      <AnimatePresence>
        {!name && <LockScreen reduced={reduced} onUnlock={setName} />}
      </AnimatePresence>
    </Surface>
  );
}
