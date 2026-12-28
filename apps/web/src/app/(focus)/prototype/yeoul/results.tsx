import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  LayoutGrid,
  Pause,
  Play,
} from 'lucide-react';
import { YeoulMark } from './brand';
import { Artwork, TITLES } from './chrome';
import {
  cameraTransform,
  planeTransform,
  type SavedWindow,
  type Shot,
  type View,
} from './camera';
import type { Finding } from './evaluate';

interface ResultsProps {
  readonly reduced: boolean;
  readonly findings: readonly Finding[];
  readonly windows: readonly SavedWindow[];
}

function ResultTitle({ item }: { readonly item: Finding }) {
  return (
    <div className="yl-title label-button relative flex shrink-0 items-center justify-center gap-2">
      <span className="yl-result-lights absolute left-4" aria-hidden="true" />
      <span className="yl-art size-icon-lg">
        <Artwork app={item.app} />
      </span>
      {TITLES[item.app]}
    </div>
  );
}

function Score({ item }: { readonly item: Finding }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <strong className="title-section">{item.title}</strong>
      <span className="text-cell tabular-nums text-muted">
        <strong className="title-banner mr-1 text-ink">{item.score}</strong>/ 25
      </span>
    </div>
  );
}

function Summary({ item }: { readonly item: Finding }) {
  return (
    <>
      <ResultTitle item={item} />
      <div className="flex flex-1 flex-col gap-3 p-5 md:p-6">
        <Score item={item} />
        <div className="flex items-start justify-between gap-4 text-body">
          <span>{item.summary}</span>
          <ArrowUpRight size={18} className="mt-0.5 text-muted" />
        </div>
      </div>
    </>
  );
}

function Analysis({ item }: { readonly item: Finding }) {
  return (
    <div className="flex size-full flex-col">
      <ResultTitle item={item} />
      <article
        className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 md:p-7"
        tabIndex={0}
        aria-label={item.title + ' 상세 분석'}
      >
        <div className="space-y-2">
          <Score item={item} />
          <p className="text-reading">{item.summary}</p>
        </div>
        <blockquote className="yl-evidence text-chat whitespace-pre-wrap px-4 py-3 text-body">
          {item.evidence}
        </blockquote>
        <ul className="flex flex-wrap gap-x-4 gap-y-2">
          {item.checks.map((check) => (
            <li key={check.label} className="text-cell flex items-center gap-1">
              {check.met ? (
                <Check size={16} className="text-pass-ink" />
              ) : (
                <Circle size={16} className="text-muted" />
              )}
              <span className="visually-hidden">
                {check.met ? '충족' : '미충족'}
              </span>
              {check.label}
            </li>
          ))}
        </ul>
        <p className="text-reading text-body">{item.feedback}</p>
      </article>
    </div>
  );
}

const TRAVEL = [0.33, 0.01, 0.19, 1] as const;

export function Results({ reduced, findings, windows }: ResultsProps) {
  const [shot, setShot] = useState<Shot>(reduced ? 'grid' : 'desk');
  const [auto, setAuto] = useState(!reduced);
  const [index, setIndex] = useState(0);
  const [settled, setSettled] = useState(reduced);
  const [view, setView] = useState<View | null>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const overviewRef = useRef<HTMLDivElement>(null);
  const openedCardRef = useRef<HTMLElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const controlsRef = useRef<HTMLButtonElement>(null);
  const total = findings.reduce((sum, item) => sum + item.score, 0);
  const overview = shot === 'grid' && settled;
  const detail = shot === 'focus';

  function measure() {
    const lens = lensRef.current;
    const grid = overviewRef.current;
    if (!lens || !grid) return;
    setView({
      lens: lens.getBoundingClientRect(),
      grid: [...grid.querySelectorAll('[data-card]')].map((el) =>
        el.getBoundingClientRect(),
      ),
    });
  }
  function finish() {
    setAuto(false);
    setSettled(reduced);
    setShot('grid');
  }
  function visit(next: number) {
    if (overview)
      openedCardRef.current =
        overviewRef.current?.querySelector<HTMLElement>(
          `[data-card="${next}"]`,
        ) ?? null;
    measure();
    setAuto(false);
    setSettled(false);
    setIndex(next);
    setShot('focus');
  }

  useLayoutEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (lensRef.current) observer.observe(lensRef.current);
    if (overviewRef.current) observer.observe(overviewRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (reduced && auto) finish();
  }, [reduced]);

  useEffect(() => {
    if (shot === 'grid') {
      const timer = window.setTimeout(
        () => setSettled(true),
        reduced ? 0 : 750,
      );
      return () => window.clearTimeout(timer);
    }
    if (!auto) return;
    const ms = shot === 'desk' ? 60 : shot === 'spread' ? 1180 : 4400;
    const timer = window.setTimeout(() => {
      if (shot === 'desk') setShot('spread');
      else if (shot === 'spread') setShot('focus');
      else if (index < findings.length - 1) setIndex(index + 1);
      else finish();
    }, ms);
    return () => window.clearTimeout(timer);
  }, [shot, index, auto, reduced, findings.length]);

  useEffect(() => {
    if (overview) {
      if (openedCardRef.current)
        openedCardRef.current.focus({ preventScroll: true });
      else headingRef.current?.focus({ preventScroll: true });
    } else controlsRef.current?.focus({ preventScroll: true });
  }, [overview]);

  useEffect(() => {
    if (overview) return;
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') finish();
      if (!detail) return;
      if (event.key === 'ArrowLeft' && index > 0) visit(index - 1);
      if (event.key === 'ArrowRight' && index < findings.length - 1)
        visit(index + 1);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [overview, detail, index, reduced, findings.length]);

  const transition = reduced
    ? { duration: 0 }
    : {
        ease: TRAVEL,
        duration: shot === 'spread' ? 0.9 : shot === 'grid' ? 0.72 : 0.82,
      };
  return (
    <div className="yl-results absolute inset-0 overflow-clip" data-shot={shot}>
      <div
        className="yl-overview absolute inset-0 overflow-y-auto"
        ref={overviewRef}
        inert={!overview}
        style={{ visibility: overview ? 'visible' : 'hidden' }}
      >
        <div className="mx-auto flex min-h-full w-full max-w-result flex-col justify-center gap-6 px-page-margin py-8">
          <div className="flex flex-wrap items-center justify-between gap-3 text-on-fill">
            <div className="flex items-center gap-3">
              <YeoulMark className="w-9" />
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="title-banner text-on-fill"
              >
                점검 공지 평가
              </h2>
            </div>
            <div className="flex items-baseline gap-2 tabular-nums">
              <strong className="yl-total">{total}</strong>
              <span className="label-field">/ 100점</span>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
            {findings.map((item, i) => (
              <button
                key={item.app}
                data-card={i}
                className="yl-result flex min-w-0 flex-col overflow-hidden bg-surface text-left"
                aria-label={item.title + ' 상세 분석 열기'}
                aria-description={`${item.score}점, ${item.summary}`}
                onClick={() => visit(i)}
              >
                <Summary item={item} />
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 text-on-fill">
            <p className="text-caption">
              직접 한 작업과 제출한 공지문을 기준으로 평가했어요.
            </p>
            <Link
              className="yl-next label-field flex items-center gap-2 px-5 py-3"
              href="/problems"
            >
              다른 문제 풀기 <ArrowRight size={18} />
            </Link>
          </div>
        </div>
      </div>
      <div className="yl-lens absolute" ref={lensRef}>
        {view && !overview && (
          <motion.div
            className="yl-camera absolute inset-0"
            initial={
              detail && !reduced
                ? { transform: cameraTransform('grid', index, view.lens) }
                : false
            }
            animate={{ transform: cameraTransform(shot, index, view.lens) }}
            transition={transition}
          >
            {findings.map((item, i) => {
              const source = windows.find((win) => win.app === item.app);
              const active = i === index;
              const showOriginal = shot === 'desk' || shot === 'spread';
              const box = showOriginal
                ? source?.box
                : shot === 'grid'
                  ? view.grid[i]
                  : undefined;
              return (
                <motion.div
                  key={item.app}
                  className="yl-plane absolute inset-0"
                  inert={!active || !detail}
                  data-plane={item.app}
                  data-far={detail && !active}
                  initial={
                    detail && !reduced
                      ? {
                          transform: planeTransform({
                            view,
                            index: i,
                            shot: 'grid',
                            active,
                          }),
                        }
                      : false
                  }
                  animate={{
                    transform: planeTransform({
                      view,
                      index: i,
                      shot,
                      source: source?.box,
                      active,
                    }),
                    opacity:
                      shot === 'desk'
                        ? source
                          ? 1
                          : 0
                        : detail && !active
                          ? reduced
                            ? 0
                            : 0.37
                          : 1,
                  }}
                  transition={transition}
                >
                  <div
                    className="yl-result absolute inset-0 overflow-hidden bg-surface"
                    onPointerDown={() => {
                      if (auto && detail) setAuto(false);
                    }}
                    onFocusCapture={() => {
                      if (auto && detail) setAuto(false);
                    }}
                    onWheel={() => {
                      if (auto && detail) setAuto(false);
                    }}
                  >
                    {showOriginal && source && box ? (
                      <div
                        className="absolute left-0 top-0 origin-top-left"
                        ref={(node) => {
                          if (node) {
                            node.replaceChildren(source.content);
                            const log =
                              source.content.querySelector<HTMLElement>(
                                '[role=log]',
                              );
                            if (log) log.scrollTop = log.scrollHeight;
                          }
                        }}
                        style={{
                          transform: `scale(${view.lens.width / box.width},${view.lens.height / box.height})`,
                        }}
                      />
                    ) : shot === 'grid' && box ? (
                      <div
                        className="absolute left-0 top-0 flex origin-top-left flex-col"
                        style={{
                          width: box.width,
                          height: box.height,
                          transform: `scale(${view.lens.width / box.width},${view.lens.height / box.height})`,
                        }}
                      >
                        <Summary item={item} />
                      </div>
                    ) : (
                      <Analysis item={item} />
                    )}
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>
      {!overview && (
        <div className="yl-controls absolute inset-x-0 z-20 flex items-center justify-center gap-2 text-on-fill">
          <div className="yl-glass flex items-center gap-1 p-1">
            <button
              ref={controlsRef}
              className="label-button flex min-h-control items-center gap-2 px-3"
              onClick={finish}
            >
              <LayoutGrid size={16} />
              전체 보기
            </button>
            {detail && (
              <>
                <button
                  disabled={index === 0}
                  aria-label="이전 역량"
                  onClick={() => visit(index - 1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span
                  className="text-cell px-1 tabular-nums"
                  aria-live="polite"
                >
                  {index + 1} / {findings.length}
                  <span className="visually-hidden">
                    {findings[index].title}
                  </span>
                </span>
                <button
                  aria-label="다음 역량"
                  onClick={() =>
                    index < findings.length - 1 ? visit(index + 1) : finish()
                  }
                >
                  <ChevronRight size={18} />
                </button>
                {!reduced && (
                  <button
                    aria-label={auto ? '자동 재생 일시 정지' : '자동 재생'}
                    onClick={() => setAuto(!auto)}
                  >
                    {auto ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
