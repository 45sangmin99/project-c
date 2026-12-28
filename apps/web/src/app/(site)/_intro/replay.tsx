import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  cubicBezier,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { FileText, PanelsTopLeft, Pause, Play } from 'lucide-react';
import { WindowBody, WindowName } from './window-ui';
import { APPS, TITLES, type App } from './chrome';
import { OVERVIEW_AT, RESULT_AT, exampleFrame, STEPS } from './example';
import {
  CAMERA_TIMES,
  DESKTOP,
  CAMERA_STOPS,
  isEnlarged,
  sceneTime,
} from './replay-camera';
import { usePlayback } from './use-playback';
import { FILES } from './task';
import {
  Changes,
  Conversation,
  Source,
  PREVIEW_AT,
  Team,
  Transcript,
} from './replay-scenes';

interface ReplayProps {
  readonly name: string;
  readonly reduced: boolean;
  readonly onFinish: () => void;
}

const TRAVEL = cubicBezier(0.32, 0, 0.16, 1);
interface WindowProps {
  readonly app: App;
  readonly name: string;
}

function WindowFrame({
  app,
  name,
  enlarged,
  children,
  time,
}: WindowProps & {
  readonly enlarged: boolean;
  readonly children: ReactNode;
  readonly time: number;
}) {
  return (
    <section
      aria-label={TITLES[app]}
      className="yl-example-window yl-glass-window flex size-full min-w-0 flex-col overflow-hidden"
    >
      <div className="yl-demo-title yl-bar relative flex shrink-0 items-center justify-center gap-2">
        <span className="yl-result-lights absolute left-5" aria-hidden="true" />
        <WindowName app={app} />
      </div>
      <WindowBody
        name={name}
        app={app}
        selected={app === 'files' && time >= PREVIEW_AT ? 'schedule' : app}
        sidebarOpen={enlarged}
      >
        <div className="yl-demo-scroll min-h-0 flex-1 overflow-y-auto">
          {children}
        </div>
      </WindowBody>
    </section>
  );
}

function useCamera(clock: MotionValue<number>, reduced: boolean) {
  const time = useTransform(() =>
    reduced ? exampleFrame(clock.get()).step.reviewAt : clock.get(),
  );
  const stops = useTransform(time, CAMERA_TIMES, CAMERA_STOPS, {
    ease: TRAVEL,
  });
  const overview = useTransform(time, [OVERVIEW_AT, RESULT_AT], [0, 1], {
    ease: TRAVEL,
  });
  return { ...stops, overview };
}

type Camera = ReturnType<typeof useCamera>;

function Wallpaper({
  camera,
  reduced,
}: {
  readonly camera: Camera;
  readonly reduced: boolean;
}) {
  const transform = useTransform(() => {
    const zoom = 1 - camera.overview.get();
    return `translate3d(${-camera.x.get() * 8}%, ${-camera.y.get() * 8}%, 0) scale(${1 + 0.26 * zoom})`;
  });
  return (
    <motion.div
      className="yl-demo-wallpaper absolute inset-0"
      aria-hidden="true"
      style={{ transform: reduced ? 'none' : transform }}
    />
  );
}

function useLens() {
  const lensRef = useRef<HTMLDivElement>(null);
  const cellRef = useRef<HTMLDivElement>(null);
  const width = useMotionValue(1);
  const height = useMotionValue(1);
  useLayoutEffect(() => {
    const lens = lensRef.current;
    const cell = cellRef.current;
    if (!lens || !cell) {
      return;
    }
    const measure = () => {
      if (!cell.offsetWidth || !cell.offsetHeight) {
        return;
      }
      width.set(lens.offsetWidth / cell.offsetWidth);
      height.set(lens.offsetHeight / cell.offsetHeight);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(lens);
    observer.observe(cell);
    measure();
    return () => observer.disconnect();
  }, [width, height]);
  return { lensRef, cellRef, width, height };
}

interface PlaneProps extends WindowProps {
  readonly camera: Camera;
  readonly lens: ReturnType<typeof useLens>;
  readonly clock: MotionValue<number>;
  readonly reduced: boolean;
  readonly active: boolean;
  readonly result: boolean;
}

function Plane({
  app,
  name,
  camera,
  lens,
  active,
  clock,
  reduced,
  result,
}: PlaneProps) {
  const [time, setTime] = useState(() => sceneTime(app, 0));
  useMotionValueEvent(clock, 'change', (seconds) => {
    setTime(sceneTime(app, Math.floor(seconds * 30) / 30));
  });
  const enlarged = reduced ? active && !result : isEnlarged(app, time);
  const focus = camera[app];
  const distance = useTransform(() =>
    Math.max(0, 1 - focus.get() - camera.overview.get()),
  );
  const opacity = useTransform(distance, [0, 0.5, 1], [1, 0.8, 0.34]);
  const filter = useTransform(() =>
    distance.get() > 0.001 ? `blur(${distance.get() * 4}px)` : 'none',
  );
  const point = DESKTOP[app];
  const transform = useTransform(() => {
    const depth = distance.get();
    if (depth === 0) {
      return 'none';
    }
    const x = (point.x - camera.x.get()) * depth;
    const y = (point.y - camera.y.get()) * depth;
    return `translate3d(${x * 4}%, ${y * 4}%, ${-depth * 360}px) rotateY(${-x * 6}deg) rotateX(${y * 4}deg) scale(${1 - 0.08 * depth})`;
  });
  const scaleX = useTransform(() => 1 + (lens.width.get() - 1) * focus.get());
  const scaleY = useTransform(() => 1 + (lens.height.get() - 1) * focus.get());
  const enlargedX = useTransform(() => scaleX.get() / lens.width.get());
  const enlargedY = useTransform(() => scaleY.get() / lens.height.get());
  return (
    <motion.div
      ref={app === 'slack' ? lens.cellRef : undefined}
      className="yl-demo-slot relative m-1 flex min-h-0 min-w-0 items-center justify-center md:m-2 lg:m-2.5"
      aria-hidden={!active && !result}
      inert={!active && !result}
      style={{
        gridColumn: point.x === -1 ? 1 : 2,
        gridRow: point.y === -1 ? 1 : 2,
        transform,
        filter,
        opacity,
      }}
    >
      <motion.div
        className={
          enlarged ? 'yl-demo-plane shrink-0' : 'yl-demo-grid size-full'
        }
        style={{
          scaleX: enlarged ? enlargedX : scaleX,
          scaleY: enlarged ? enlargedY : scaleY,
        }}
      >
        <WindowFrame name={name} app={app} time={time} enlarged={enlarged}>
          <Scene app={app} name={name} time={time} reduced={reduced} />
        </WindowFrame>
      </motion.div>
    </motion.div>
  );
}

function Scene({
  app,
  name,
  time,
  reduced,
}: WindowProps & { readonly time: number; readonly reduced: boolean }) {
  switch (app) {
    case 'slack':
      return <Team name={name} time={time} reduced={reduced} />;
    case 'files':
      return <Source time={time} />;
    case 'orca':
      return time >= STEPS[4].at ? (
        <Transcript />
      ) : (
        <Conversation time={time} reduced={reduced} />
      );
    case 'vsc':
      return <Changes time={time} />;
  }
}

function Attachment({ clock }: { readonly clock: MotionValue<number> }) {
  const at = STEPS[2].at;
  const style = useTransform(
    clock,
    [at - 0.8, at - 0.45, at - 0.2, at + 0.06],
    {
      opacity: [0, 1, 1, 0],
      transform: [
        'translate3d(22cqw, -13cqh, 0px) rotate(0deg) scale(0.82)',
        'translate3d(4cqw, -12cqh, 90px) rotate(-5deg) scale(1.1)',
        'translate3d(-12cqw, 8cqh, 60px) rotate(-2deg) scale(1)',
        'translate3d(-20cqw, 17cqh, 0px) rotate(0deg) scale(0.8)',
      ],
    },
  );
  return (
    <motion.div
      style={style}
      aria-hidden="true"
      className="yl-demo-file label-field absolute flex items-center gap-2 px-4 py-3"
    >
      <FileText size={20} className="text-blue-hover" />
      {FILES.schedule.name}
    </motion.div>
  );
}

function cameraTransform(x: number, y: number) {
  return `translate3d(round(${-25 * x}%, 1px), round(${-25 * y}%, 1px), 0)`;
}

function ReplayStage({
  clock,
  camera,
  reduced,
  name,
  active,
  result,
}: Pick<ReplayProps, 'reduced' | 'name'> & {
  readonly clock: MotionValue<number>;
  readonly camera: Camera;
  readonly active: App;
  readonly result: boolean;
}) {
  const lens = useLens();
  const transform = useTransform(() =>
    cameraTransform(camera.x.get(), camera.y.get()),
  );
  return (
    <div className="yl-example-track relative mx-auto my-auto min-h-0 w-full max-w-page flex-1">
      <motion.div
        className="yl-demo-space absolute inset-0 -m-1 grid grid-cols-2 grid-rows-2 md:-m-2 lg:-m-2.5"
        style={{ transform }}
      >
        {APPS.map((app) => (
          <Plane
            key={app}
            name={name}
            app={app}
            camera={camera}
            lens={lens}
            clock={clock}
            active={active === app}
            reduced={reduced}
            result={result}
          />
        ))}
      </motion.div>
      <div
        ref={lens.lensRef}
        className="yl-demo-lens pointer-events-none absolute inset-0 m-auto grid place-items-center"
      >
        {!reduced && (active === 'files' || active === 'orca') && (
          <Attachment clock={clock} />
        )}
      </div>
    </div>
  );
}

export function Replay({ reduced, name, onFinish }: ReplayProps) {
  const { clock, step, result, paused, toggle } = usePlayback(onFinish);
  const camera = useCamera(clock, reduced);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const progress = useTransform(clock, [0, RESULT_AT], [0, 1]);
  useLayoutEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section
      aria-label="예시 문제풀이"
      data-complete={result}
      aria-keyshortcuts="ArrowLeft ArrowRight Space Escape"
      className="yl-replay absolute inset-0 flex flex-col overflow-clip text-on-fill"
    >
      <Wallpaper camera={camera} reduced={reduced} />
      <div className="yl-example-top flex shrink-0 items-center">
        <h2
          ref={titleRef}
          tabIndex={-1}
          className="label-field flex items-center gap-2 text-on-fill outline-none"
        >
          <PanelsTopLeft size={18} aria-hidden="true" />
          예시 문제풀이
        </h2>
      </div>
      <ReplayStage
        active={step.app}
        result={result}
        camera={camera}
        clock={clock}
        name={name}
        reduced={reduced}
      />
      <div className="yl-demo-bottom flex shrink-0 items-center justify-center">
        <div className="yl-demo-glass flex w-full max-w-[24rem] items-center gap-3 rounded-full py-1.5 pr-6 pl-1.5">
          <button
            type="button"
            className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-on-fill/15"
            aria-label={paused ? '재생' : '일시정지'}
            onClick={toggle}
            disabled={result}
          >
            {paused && !result ? (
              <Play size={17} fill="currentColor" />
            ) : (
              <Pause size={17} fill="currentColor" />
            )}
          </button>
          <span className="label-field shrink-0" role="status">
            {step.title}
          </span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-on-fill/30">
            <motion.div
              className="size-full origin-left bg-on-fill"
              style={{ scaleX: progress }}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
