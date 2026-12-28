import { useEffect, useState } from 'react';
import {
  animate,
  AnimatePresence,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  ChartNoAxesCombined,
  Check,
  FileText,
  Pause,
  Play,
  PanelsTopLeft,
} from 'lucide-react';
import { ResultRadar } from '@/components/report/result-radar';
import { Team } from './replay-scenes';
import { Artwork } from './chrome';
import { WindowBody, WindowName, ChatTitle } from './window-ui';
import { DATE, AFTER } from './example';
import './pane.css';
import './replay.css';
import './intro-story.css';

const BUILD = 2.3;
const REPORT = 5.6;
const END = 8;
const NAME = '지우';
const MESSAGES = [
  '일정 파일로 공지 초안을 써 줘.',
  '7월 8일 오전 2시부터 4시까지 점검해요.',
  '어떤 서비스가 중단돼?',
  '결제와 환불이 중단돼요.',
  '주문 내역 조회는 가능하지?',
  '네, 정상 이용할 수 있어요.',
  '시간은 남기고 한 문장으로 줄여 줘.',
  '핵심 내용만 담았어요.',
  '120자 이내인지 확인해 줘.',
  '글자 수와 점검 시간을 확인했어요.',
];
const SCORES = {
  설계: 52,
  결과물: 91,
  '리소스 활용': 76,
  이해도: 87,
  검증: 95,
  소통: 81,
};

function Draft({ elapsed }: { readonly elapsed: number }) {
  const last = Math.min(Math.floor(elapsed / 0.245), MESSAGES.length - 1);
  const done = last === MESSAGES.length - 1;
  return (
    <div className="yl-demo-body os-draft">
      <ChatTitle count={1} />
      <div className="os-history">
        <div
          className="os-messages"
          style={{
            transform:
              'translateY(calc(' +
              Math.min(0, 3 - last) +
              ' * var(--row-height)))',
          }}
        >
          {MESSAGES.slice(0, last + 1).map((text, index) => (
            <div key={text} className="os-message">
              {index % 2 === 0 ? (
                <p className="yl-question">{text}</p>
              ) : (
                <>
                  <span className="yl-art size-6">
                    <Artwork app="orca" />
                  </span>
                  <p>{text}</p>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="os-output">
        <div className="flex items-center gap-2">
          <FileText size={18} />
          <b>공지문.txt</b>
          <span className="ml-auto flex items-center gap-1 text-pass-ink">
            {done ? (
              <>
                <Check size={18} />
                제출 완료
              </>
            ) : last < 5 ? (
              '초안 작성 중'
            ) : (
              '문장 다듬는 중'
            )}
          </span>
        </div>
        <p>
          {last < 1
            ? '점검 일정.txt를 읽고 있어요…'
            : DATE +
              ' ' +
              (last < 3
                ? '점검을 진행합니다.'
                : last < 7
                  ? '점검을 진행합니다. 결제와 환불이 중단됩니다.'
                  : AFTER)}
        </p>
      </div>
    </div>
  );
}

function Report() {
  return (
    <div className="yl-sheet os-report">
      <h2>당신의 강점과 약점을 분석해 드려요.</h2>
      <div className="os-summary">
        <div className="os-radar">
          <ResultRadar scores={SCORES} />
        </div>
        <dl>
          <div>
            <dt>강점 · 검증 {SCORES.검증}점</dt>
            <dd>점검 시간과 글자 수를 다시 확인했어요.</dd>
          </div>
          <div>
            <dt>약점 · 설계 {SCORES.설계}점</dt>
            <dd>첫 요청에 120자 제한을 함께 알려 주세요.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function IntroStory({ onFinish }: { readonly onFinish: () => void }) {
  const reduced = useReducedMotion();
  const clock = useMotionValue(0);
  const progress = useTransform(clock, [0, END], [0, 1]);
  const [time, setTime] = useState(0);
  const [paused, setPaused] = useState(false);
  useMotionValueEvent(clock, 'change', (value) =>
    setTime(Math.floor(value * 20) / 20),
  );
  useEffect(() => {
    if (paused) return;
    const playback = animate(clock, END, {
      duration: END - clock.get(),
      ease: 'linear',
      onComplete: onFinish,
    });
    function sync() {
      if (document.hidden) playback.pause();
      else playback.play();
    }
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      playback.stop();
    };
  }, [clock, onFinish, paused]);
  const app = time < BUILD ? 'slack' : time < REPORT ? 'orca' : 'report';
  const title =
    app === 'slack'
      ? '담당자와 대화'
      : app === 'orca'
        ? 'AI와 결과물 만들기'
        : '강점과 약점 분석';
  return (
    <section
      className="yl yl-replay os-story absolute inset-0 flex flex-col overflow-clip text-on-fill"
      aria-label="예시 문제풀이"
    >
      <div className="yl-example-top flex shrink-0 items-center">
        <h2 className="label-field flex items-center gap-2 text-on-fill">
          <PanelsTopLeft size={18} />
          예시 문제풀이
        </h2>
      </div>
      <div className="yl-example-track relative mx-auto my-auto min-h-0 w-full flex-1">
        <AnimatePresence initial={false}>
          <motion.div
            key={app}
            className="yl-demo-slot absolute inset-0 grid place-items-center"
            initial={{
              opacity: 0,
              x: reduced ? 0 : '36%',
              scale: reduced ? 1 : 0.87,
            }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{
              opacity: 0,
              x: reduced ? 0 : '-36%',
              scale: reduced ? 1 : 0.87,
            }}
            transition={{
              duration: reduced ? 0 : 0.34,
              ease: [0.32, 0, 0.16, 1],
            }}
          >
            <div className="yl-demo-plane">
              <section className="yl-example-window yl-glass-window flex size-full min-w-0 flex-col overflow-hidden">
                <div className="yl-demo-title yl-bar relative flex shrink-0 items-center justify-center gap-2">
                  <span
                    className="yl-result-lights absolute left-5"
                    aria-hidden="true"
                  />
                  {app === 'report' ? (
                    <>
                      <ChartNoAxesCombined size={22} />
                      역량 리포트
                    </>
                  ) : (
                    <WindowName app={app} />
                  )}
                </div>
                {app === 'report' ? (
                  <Report />
                ) : (
                  <WindowBody app={app} name={NAME} sidebarOpen>
                    <div className="yl-demo-scroll min-h-0 flex-1 overflow-y-auto">
                      {app === 'slack' ? (
                        <Team
                          name={NAME}
                          time={1.15 + time * 2.15}
                          reduced={Boolean(reduced)}
                        />
                      ) : (
                        <Draft elapsed={time - BUILD} />
                      )}
                    </div>
                  </WindowBody>
                )}
              </section>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="yl-demo-bottom flex shrink-0 items-center justify-center">
        <div className="yl-demo-glass flex w-full max-w-[32rem] items-center gap-3 rounded-full p-1.5 pr-6">
          <button
            className="grid size-11 place-items-center rounded-full hover:bg-on-fill/15"
            type="button"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? '재생' : '일시정지'}
          >
            {paused ? (
              <Play size={17} fill="currentColor" />
            ) : (
              <Pause size={17} fill="currentColor" />
            )}
          </button>
          <span className="label-field shrink-0">{title}</span>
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
