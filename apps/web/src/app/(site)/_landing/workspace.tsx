import {
  IconCheck,
  IconDots,
  IconFileSpreadsheet,
  IconHash,
  IconHeadphones,
  IconLayoutSidebar,
  IconMarkdown,
  IconPaperclip,
  IconArrowUp,
  IconFileText,
} from '@tabler/icons-react';
import {
  easeInOut,
  motion,
  useTransform,
  type MotionValue,
} from 'motion/react';
import Image from 'next/image';
import { phraseOpacity } from '@/app/(focus)/prototype/yeoul/message-timing';
import { HANDOFF } from './journey';
import {
  ANSWER,
  ANSWER_AT,
  PROMPT,
  SEND_AT,
  FILES,
  fileWindow,
  TYPE_FROM,
  TYPE_UNTIL,
} from './orca-timing';
import { CatFace } from '@/app/(focus)/prototype/yeoul/spinx-cat';
import { Icon } from '@/components/ui/icon';
import { BUS_EXAMPLE } from '../bus-example';
import type { SceneProps } from './use-arrival';

function TitleBar({ app }: { readonly app: 'Slack' | 'Orca' }) {
  return (
    <div className="grid grid-cols-[1fr_auto_1fr] items-center border-b border-line-row bg-soft/70 px-4 py-2.5 md:px-5">
      <div className="flex gap-1.5" aria-hidden="true">
        <span className="size-3 rounded-round bg-[#ff6058]" />
        <span className="size-3 rounded-round bg-[#ffbd44]" />
        <span className="size-3 rounded-round bg-[#28c840]" />
      </div>
      <h3 className="label-field flex items-center gap-1.5">
        <Image
          src={app === 'Slack' ? '/solver/slack.svg' : '/solver/codex.png'}
          alt=""
          className="rounded-control"
          width={22}
          height={22}
          unoptimized
        />
        {app}
      </h3>
      <Icon icon={IconLayoutSidebar} className="justify-self-end text-dim" />
    </div>
  );
}

function Portrait({ time }: { readonly time: MotionValue<number> }) {
  const opacity = useTransform(time, HANDOFF, [0, 1]);
  return (
    <motion.svg
      aria-hidden="true"
      viewBox="0 -9 88 88"
      className="block size-full fill-[#151517]"
      style={{ opacity }}
    >
      <CatFace />
    </motion.svg>
  );
}

export function Slack(props: SceneProps) {
  const phase = useTransform(props.content, [0, 0.62], [0, 1]);
  const opacity = useTransform(phase, [0, 0.46], [0, 1]);
  const file = useTransform(phase, [0.34, 1], [0, 1]);
  const rise = useTransform(phase, [0.34, 1], ['10%', '0%']);
  return (
    <div className="overflow-hidden rounded-window border border-line bg-surface shadow-window">
      <TitleBar app="Slack" />
      <div className="flex items-center gap-1 border-b border-line-row px-5 py-3 md:px-7">
        <Icon icon={IconHash} size={20} />
        <strong className="title-sub">교통정책팀</strong>
        <Icon icon={IconHeadphones} size={20} className="ml-auto text-muted" />
        <Icon icon={IconDots} size={20} className="ml-3 text-muted" />
      </div>
      <div className="flex items-start gap-3 p-5 md:gap-4 md:p-7 lg:p-9">
        <div
          data-landing="slack"
          className="size-10 shrink-0 rounded-panel bg-[#e4e5fb] md:size-12"
        >
          <Portrait time={props.time} />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <strong className="title-sub">김지우</strong>
            <span className="text-caption text-muted">오전 9:41</span>
          </div>
          <motion.p
            style={{ opacity }}
            className="text-reading mt-1.5 text-pretty text-body lg:text-post"
          >
            새 정류장을 어디에 설치하면 좋을까요? <br />
            101번과 203번이 모두 지나는 곳 중 주민들의 평균 도보 거리가 가장
            짧은 곳을 찾아주세요.
          </motion.p>
          <motion.div
            style={{ opacity: file, y: rise }}
            className="mt-4 flex w-fit items-center gap-3 rounded-panel border border-line bg-row-hover py-2.5 pr-7 pl-3"
          >
            <Icon
              icon={IconFileSpreadsheet}
              className="text-pass-ink"
              size={24}
            />
            <span className="grid">
              <strong className="label-primary">{BUS_EXAMPLE.file}</strong>
              <span className="text-micro text-muted">정류장 후보지 3곳</span>
            </span>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

function Output({
  time,
  index,
}: {
  readonly time: MotionValue<number>;
  readonly index: number;
}) {
  const opacity = useTransform(time, fileWindow(index), [0, 1], {
    ease: easeInOut,
  });
  return (
    <motion.li
      style={{ opacity }}
      className="flex min-h-control-lg items-center gap-2.5 rounded-panel border border-line bg-surface px-3.5 py-2.5"
    >
      <Icon icon={IconFileText} size={20} className="text-muted" />
      <span className="label-primary">{FILES[index]}</span>
      <Icon icon={IconCheck} size={16} className="ml-auto text-pass-ink" />
    </motion.li>
  );
}

function ReplyPhrase({
  time,
  at,
  text,
}: {
  readonly time: MotionValue<number>;
  readonly at: number;
  readonly text: string;
}) {
  const opacity = useTransform(() =>
    phraseOpacity((time.get() - ANSWER_AT) * 1000, at),
  );
  return <motion.span style={{ opacity }}>{text}</motion.span>;
}

function SendButton({ time }: { readonly time: MotionValue<number> }) {
  const arrow = useTransform(time, [-0.06, 0.04], [1, 0]);
  const backgroundColor = useTransform(
    time,
    [-0.06, 0.12],
    ['#15233b', '#e4e5fb'],
  );
  const scale = useTransform(time, [-0.04, SEND_AT, 0.27], [1, 0.88, 1], {
    ease: easeInOut,
  });
  return (
    <span
      data-landing="orca"
      className="relative grid size-10 place-items-center"
    >
      <motion.span
        style={{ scale, backgroundColor }}
        className="absolute inset-0 grid place-items-center rounded-round text-on-fill"
      >
        <motion.span style={{ opacity: arrow }} className="flex">
          <Icon icon={IconArrowUp} size={20} />
        </motion.span>
      </motion.span>
      <span className="relative size-full">
        <Portrait time={time} />
      </span>
    </span>
  );
}

export function Orca(props: SceneProps) {
  const typing = useTransform(props.content, [TYPE_FROM, TYPE_UNTIL], [0, 1]);
  const prompt = useTransform(() =>
    PROMPT.slice(0, Math.floor(typing.get() * PROMPT.length)),
  );
  const caret = useTransform(
    props.content,
    [TYPE_FROM, TYPE_FROM + 0.02, TYPE_UNTIL, 0],
    [0, 1, 1, 0],
  );
  return (
    <div className="overflow-hidden rounded-window border border-line bg-surface shadow-window">
      <TitleBar app="Orca" />
      <div className="grid gap-5 p-5 md:p-7 lg:gap-6 lg:p-9">
        <div className="rounded-window border border-line bg-soft p-4">
          <div className="mb-3 flex items-center gap-1.5 text-muted">
            <Icon icon={IconPaperclip} size={16} />
            <span className="label-head">{BUS_EXAMPLE.file}</span>
          </div>
          <p className="text-reading relative text-body lg:text-post">
            <span className="opacity-0">{PROMPT}</span>
            <span aria-hidden="true" className="absolute inset-0">
              <motion.span>{prompt}</motion.span>
              <motion.span
                className="absolute font-semibold text-blue"
                style={{ opacity: caret }}
              >
                |
              </motion.span>
            </span>
          </p>
          <div className="mt-3 flex items-center justify-between text-muted">
            <Icon icon={IconMarkdown} size={20} />
            <SendButton time={props.time} />
          </div>
        </div>
        <p className="text-reading text-body">
          {ANSWER.phrases.map((phrase) => (
            <ReplyPhrase key={phrase.at} time={props.content} {...phrase} />
          ))}
        </p>
        <ul className="grid gap-2" aria-label="생성된 파일">
          {FILES.map((name, index) => (
            <Output key={name} time={props.content} index={index} />
          ))}
        </ul>
      </div>
    </div>
  );
}
