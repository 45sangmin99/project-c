import { useMemo, type ReactNode } from 'react';
import { FADE_MS, phraseOpacity, planMessage } from './message-timing';
import { WINDOW_EASE } from '@/components/solver/mac-desktop/motion-timing';

const INK_EASE = 'cubic-bezier(' + WINDOW_EASE.join(',') + ')';

export function Phrase({
  at,
  elapsedMs,
  onShown,
  children,
}: {
  readonly at: number;
  readonly elapsedMs?: number | 'complete';
  readonly onShown?: () => void;
  readonly children: ReactNode;
}) {
  if (elapsedMs === 'complete') return children;
  return (
    <span
      onAnimationEnd={onShown}
      className={elapsedMs === undefined ? 'yl-phrase' : undefined}
      style={
        elapsedMs === undefined
          ? {
              animationDelay: at + 'ms',
              animationDuration: FADE_MS + 'ms',
              animationTimingFunction: INK_EASE,
            }
          : { opacity: phraseOpacity(elapsedMs, at) }
      }
    >
      {children}
    </span>
  );
}

interface IncomingTextProps {
  readonly text: string;
  readonly className?: string;
  readonly delayMs?: number;
  readonly elapsedMs?: number;
  readonly instant?: boolean;
  readonly children?: ReactNode;
}

export function IncomingText({
  text,
  className,
  delayMs = 0,
  elapsedMs,
  instant,
  children,
}: IncomingTextProps) {
  const { phrases, duration } = useMemo(() => planMessage(text), [text]);
  // 실제 대화는 CSS로 한 번만 재생하고 예시는 정지와 되감기가 가능한 시계를 따른다.
  const complete =
    instant || (elapsedMs !== undefined && elapsedMs >= duration);
  return (
    <>
      <p className={className}>
        {complete
          ? text
          : phrases.map((phrase, index) => (
              <Phrase
                key={index}
                at={delayMs + phrase.at}
                elapsedMs={elapsedMs}
              >
                {phrase.text}
              </Phrase>
            ))}
      </p>
      {children && (
        <div
          className={complete ? undefined : 'yl-reply-action'}
          style={{ animationDelay: duration + delayMs + 'ms' }}
        >
          {children}
        </div>
      )}
    </>
  );
}
