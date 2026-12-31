'use client';
import { useEffect, useRef, useState } from 'react';
import { BrandWordmark } from '@/components/ui/brand-mark';
import styles from './replay-landing.module.css';

const highlights = [
  {
    turn: 6,
    mark: '!!',
    label: '탁월한 판단',
    text: '코드가 다르자 버전부터 비교했어요.',
  },
  {
    turn: 13,
    mark: '??',
    label: '치명적인 실수',
    text: '테스트로 확인한 범위를 넘어 결론을 내렸어요.',
  },
];
const arrival = 1580;
const departure = arrival + 2000;
const finish = departure + 1550;
function position(ms: number) {
  if (ms < arrival) return 1 + (5 * Math.max(0, ms - 280)) / 1300;
  if (ms < departure) return 6;
  return 6 + (7 * (ms - departure)) / 1550;
}

export function ReplayLanding() {
  const frame = useRef<HTMLIFrameElement>(null);
  const controls = useRef<(turn?: number) => void>(() => {});
  const [current, setCurrent] = useState(1);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const iframe = frame.current!;
    const area = iframe.parentElement!;
    const track = area.parentElement!;
    let ready = false,
      running = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let elapsed = running ? 0 : arrival,
      last = 0,
      raf = 0,
      turn = running ? 1 : 6;
    const timeout = setTimeout(() => {
      if (!ready) setFailed(true);
    }, 14000);
    function fit() {
      const { width, height } = area.getBoundingClientRect();
      if (!width) return;
      const base = Math.max(width, window.innerWidth <= 720 ? 365 : 1130);
      iframe.style.width = base + 'px';
      iframe.style.height = (height * base) / width + 'px';
      iframe.style.transform = 'scale(' + width / base + ')';
    }
    const observer = new ResizeObserver(fit);
    observer.observe(area);
    fit();
    function show(value: number) {
      turn = value;
      setCurrent(
        value < 6
          ? Math.floor(value)
          : value > 6 && value < 13
            ? Math.min(12, Math.ceil(value))
            : Math.round(value),
      );
      track.style.setProperty('--progress', ((value - 1) / 15) * 100 + '%');
      if (ready)
        iframe.contentWindow?.postMessage({ position: value }, location.origin);
    }
    function tick(now: number) {
      if (last) elapsed = Math.min(finish, elapsed + Math.max(0, now - last));
      last = now;
      const value = position(elapsed);
      if (value !== turn) show(value);
      if (elapsed < finish) raf = requestAnimationFrame(tick);
      else running = false;
    }
    function stop() {
      cancelAnimationFrame(raf);
      running = false;
    }
    controls.current = (selected) => {
      stop();
      if (selected) {
        show(selected);
        return;
      }
      elapsed = last = 0;
      running = true;
      show(1);
      if (ready) raf = requestAnimationFrame(tick);
    };
    function receive(event: MessageEvent) {
      if (
        event.source !== iframe.contentWindow ||
        event.origin !== location.origin
      )
        return;
      const data = event.data;
      if (data === 'review:ready') {
        clearTimeout(timeout);
        ready = true;
        setFailed(false);
        show(turn);
        if (running) raf = requestAnimationFrame(tick);
      } else if (data === 'review:pause') stop();
      else if (data === 'review:exit') location.assign('/problems');
      else if (
        !running &&
        Number.isInteger(data?.activeTurn) &&
        data.activeTurn >= 1 &&
        data.activeTurn <= 16
      ) {
        turn = data.activeTurn;
        setCurrent(turn);
        track.style.setProperty('--progress', ((turn - 1) / 15) * 100 + '%');
      }
    }
    function resetClock() {
      last = 0;
    }
    window.addEventListener('message', receive);
    document.addEventListener('visibilitychange', resetClock);
    iframe.src = '/solution/review?step=1';
    return () => {
      stop();
      clearTimeout(timeout);
      observer.disconnect();
      window.removeEventListener('message', receive);
      document.removeEventListener('visibilitychange', resetClock);
    };
  }, [retry]);
  const active = highlights.find((h) => h.turn === current);
  return (
    <main data-landing-page="" className={styles.page}>
      <div className={styles.stage} data-mark={active?.mark}>
        <div className={styles.top}>
          <h1>
            <BrandWordmark />
          </h1>
          <span>
            대화　<b>{String(current).padStart(2, '0')} / 16</b>
          </span>
        </div>
        <div className={styles.mobile}>
          {highlights.map((h) => (
            <button
              key={h.turn}
              data-tone={h.mark}
              aria-pressed={current === h.turn}
              onClick={() => controls.current(h.turn)}
            >
              <strong>{h.mark}</strong>
              <span>
                {h.turn}번째 · {h.label}
                <small>{h.text}</small>
              </span>
            </button>
          ))}
        </div>
        <div className={styles.layout}>
          <div className={styles.rail}>
            {Array.from({ length: 16 }, (_, i) => {
              const turn = i + 1,
                h = highlights.find((item) => item.turn === turn);
              return (
                <button
                  key={turn}
                  aria-label={turn + '번째 대화 ' + (h?.label ?? '')}
                  data-tone={h?.mark}
                  aria-pressed={current === turn}
                  onClick={() => controls.current(turn)}
                >
                  {h ? (
                    <>
                      <strong>{h.mark}</strong>
                      <span>
                        {turn}번째 · {h.label}
                        <small>{h.text}</small>
                      </span>
                    </>
                  ) : (
                    <i>{turn === 1 ? '01' : turn === 16 ? '16' : ''}</i>
                  )}
                </button>
              );
            })}
          </div>
          <div className={styles.screen}>
            <iframe title="풀이 복기" ref={frame} key={retry} />
            {failed && (
              <button
                className={styles.retry}
                onClick={() => {
                  setFailed(false);
                  setRetry(retry + 1);
                }}
              >
                복기 다시 불러오기
              </button>
            )}
          </div>
        </div>
        <div className={styles.actions}>
          <button onClick={() => controls.current()}>↻　다시 보기</button>
          <a href="/login?next=/problems">로그인하고 문제 풀기　→</a>
        </div>
      </div>
    </main>
  );
}
