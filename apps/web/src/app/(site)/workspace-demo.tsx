'use client';

import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ArrowUpRight,
  BusFront,
  Plus,
  Square,
  SquarePen,
  Check,
  Clock3,
  FileText,
  Files,
  FileCode2,
  Paperclip,
  FolderOpen,
  Monitor,
  MousePointer2,
  NotebookPen,
  Pause,
  Play,
  Search,
  Settings,
  SquareTerminal,
  Table2,
  Terminal,
  ChevronDown,
  ChevronRight,
  GitBranch,
  X,
  Send,
  Hash,
  MessageSquare,
} from 'lucide-react';
import { AppIcon } from '@/components/solver/desktop-art';
import { STATEMENT } from '@/components/solver/solver';
import { BUS_EXAMPLE as example } from './bus-example';
import { COMPARISON_HTML, COMPARISON_MARKUP } from './stop-comparison';
import { useDemoClock } from './use-demo-clock';
import styles from './workspace-demo.module.css';

const FILE = example.file;
const OUTPUT = example.output;
const VERIFY = 62;
const BUILD = 128;
const WRITE = 153;
const PREVIEW = 191;
const SUBMIT = 220;
const outputLines = COMPARISON_HTML.split('\n').length;
const turns = [
  {
    start: 14,
    send: 34,
    answer: 41,
    prompt: '평균 도보 거리가 가장 짧은 곳은 어디야?',
    reply: '세 곳 중 시장 앞이 평균 120m로 가장 짧아요.',
  },
  {
    start: VERIFY,
    send: 82,
    answer: 90,
    prompt: example.request,
    reply: example.correction,
  },
  {
    start: BUILD,
    send: BUILD + 17,
    answer: PREVIEW,
    prompt: `비교표와 추천 이유를 ${OUTPUT}에 담아 줘.`,
    reply: '도보 거리 차이 70m도 표시했어요.',
  },
];

const STEPS = [
  { start: 0, show: 54, label: '과제 확인' },
  { start: VERIFY, show: PREVIEW + 5, label: 'AI와 작업' },
  { start: SUBMIT, show: 238, label: '제출' },
];

function typed(value: string, progress: number) {
  return value.slice(0, Math.floor(value.length * Math.max(0, progress)));
}

function targetAt(tick: number) {
  if (tick < 11) return 'brief';
  if (tick < 26) return 'file';
  if (tick < turns[0].send) return 'prompt';
  if (tick < 48) return 'result';
  if (tick < VERIFY) return 'constraint';
  if (tick < turns[1].send) return 'prompt';
  if (tick < BUILD) return 'result';
  if (tick < turns[2].send) return 'prompt';
  if (tick < WRITE) return 'result';
  if (tick < SUBMIT) return 'editor';
  return 'submit';
}

// 시연 속 커서만 움직인다. 실제 입력, 파일 저장, 제출은 하지 않는다.
function DemoCursor({ target }: { readonly target: string }) {
  const cursor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pointer = cursor.current;
    const frame = pointer?.parentElement;
    const anchor = frame?.querySelector<HTMLElement>(
      `[data-target="${target}"]`,
    );
    if (!pointer || !frame || !anchor) return;
    const place = () => {
      const area = frame.getBoundingClientRect();
      const box = anchor.getBoundingClientRect();
      const x = box.left + box.width * 0.8 - area.left;
      const y =
        (target === 'editor' ? box.top + 12 : box.bottom - 4) - area.top;
      pointer.style.transform = `translate(${x}px, ${y}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(frame);
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [target]);
  return (
    <span ref={cursor} className={styles.pointer}>
      <MousePointer2 />
    </span>
  );
}

function SphinxAvatar() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 40"
      className={styles.sphinx}
      fill="currentColor"
    >
      <path d="M7 12a7 7 0 0 1 7-7h2a8 8 0 0 1 7.5 5.2L27 20h-4l-3.5 7-3.5-7v-8Z" />
      <path d="M8 14h6v6l4 8h3l3-6h3a9 9 0 0 1 9 9v1h-8a4 4 0 0 1 4-4v-2a6 6 0 0 0-6 6H4a5 5 0 0 1 5-5h3v-5h-2a2 2 0 0 1-2-2v-1H6Z" />
    </svg>
  );
}

function SlackPost({
  me = false,
  target,
  children,
}: {
  readonly me?: boolean;
  readonly target?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={styles.post} data-target={target}>
      {me ? <SphinxAvatar /> : <BusFront className={styles.bus} />}
      <div>
        <b>{me ? '나' : '교통과'}</b>
        <small>오전 10:00</small>
        {children}
      </div>
    </div>
  );
}

function Slack({ tick }: { readonly tick: number }) {
  return (
    <div className={styles.slack}>
      <h3>
        <AppIcon app="slack" />
        Slack
      </h3>
      <strong>
        <Hash />
        교통과
      </strong>
      <SlackPost target="brief">
        <p>새 버스 정류장 위치를 추천하는 시스템을 만들어 주세요.</p>
        <p>
          <code>{FILE}</code>에서 101번과 203번이 모두 지나는 후보지만 추려서
          주민들의 평균 도보 거리가 가장 짧은 곳을 추천해 주세요.
        </p>
        <p>
          비교표와 추천 이유는 <code>{OUTPUT}</code>로 부탁드려요.
        </p>
      </SlackPost>
      {tick >= 25 && (
        <SlackPost me>
          <p>도보 거리 차이도 표시할까요?</p>
        </SlackPost>
      )}
      {tick >= 44 && (
        <SlackPost target="constraint">
          <p>네, 몇 m 더 가까운지도 보여 주세요.</p>
        </SlackPost>
      )}
      {tick >= PREVIEW && (
        <SlackPost me>
          <p>도서관 앞이 시청 앞보다 70m 더 가까워요.</p>
        </SlackPost>
      )}
      <span>
        교통과에 메시지 보내기 <Send />
      </span>
    </div>
  );
}

function Activity({ tick }: { readonly tick: number }) {
  if (tick < turns[1].send) {
    return (
      <>
        <FileText /> <code>{FILE}</code> 읽음
      </>
    );
  }
  if (tick < turns[2].send) {
    return (
      <>
        <Terminal /> <code>grep 101 {FILE} | grep 203</code>
      </>
    );
  }
  return (
    <>
      <FileCode2 />
      <code>{OUTPUT}</code>
      {tick < PREVIEW ? (
        '작성 중…'
      ) : (
        <>
          <em>+{outputLines}</em>
          <Check />
        </>
      )}
    </>
  );
}

function Exchange({
  tick,
  terminal = false,
}: {
  readonly tick: number;
  readonly terminal?: boolean;
}) {
  const index = tick >= BUILD ? 2 : tick >= VERIFY ? 1 : 0;
  const turn = turns[index];
  const sent = tick >= turn.send;
  const busy = sent && tick < turn.answer;
  const draft = typed(
    turn.prompt,
    (tick - turn.start + 1) / (turn.send - turn.start),
  );
  const file = index === 0 && (
    <strong className={styles.attachment} data-target="file">
      <Paperclip /> {FILE}
    </strong>
  );
  const result = sent && (
    <div className={styles.result} data-target="result">
      <div className={styles.activity}>
        <Activity tick={tick} />
      </div>
      {!busy && (
        <p>
          {typed(turn.reply, (tick - turn.answer + 1) / (index === 2 ? 5 : 12))}
        </p>
      )}
    </div>
  );

  if (terminal) {
    return (
      <div className={styles.exchange}>
        {file}
        <p data-target="prompt">
          <b>›</b> {draft}
          {!sent && <i />}
        </p>
        {result}
      </div>
    );
  }

  return (
    <>
      <div className={styles.exchange}>
        {index > 0 && tick < WRITE && (
          <div className={styles.history} data-sent={sent}>
            <p className={styles.prompt}>{turns[index - 1].prompt}</p>
            <p>{turns[index - 1].reply}</p>
          </div>
        )}
        {sent && (
          <>
            {file}
            <p className={styles.prompt}>{turn.prompt}</p>
            {result}
          </>
        )}
      </div>
      <div className={styles.composer} data-target="prompt">
        {!sent && file}
        <p>
          {sent ? '후속 작업 요청' : draft || 'AI에 요청하기'}
          {!sent && <i />}
        </p>
        <div>
          <Plus />
          <FolderOpen /> 답안 작성 <ChevronDown />
          <span>{busy ? <Square fill="currentColor" /> : <ArrowUp />}</span>
        </div>
      </div>
    </>
  );
}

function HtmlDocument({ tick }: { readonly tick: number }) {
  if (tick < PREVIEW) {
    return (
      <pre className={styles.markup}>
        {typed(COMPARISON_MARKUP, (tick - WRITE + 1) / 32)}
        <i />
      </pre>
    );
  }
  return (
    <iframe
      className={styles.preview}
      sandbox=""
      tabIndex={-1}
      title="정류장 비교표 미리보기"
      srcDoc={COMPARISON_HTML}
    />
  );
}

function DesktopScene({ tick }: { readonly tick: number }) {
  const writing = tick >= WRITE;
  return (
    <div className={styles.desktop} data-writing={writing}>
      <Slack tick={tick} />
      <div className={styles.agent}>
        <h3>
          <SquareTerminal /> AI
          <SquarePen />
        </h3>
        <Exchange tick={tick} />
      </div>
      {writing && (
        <div className={styles.output} data-target="editor">
          <h3>
            <FileCode2 /> {OUTPUT}
          </h3>
          <HtmlDocument tick={tick} />
          <strong>
            {tick >= SUBMIT + 7 ? (
              <>
                <Check />
                제출 완료
              </>
            ) : tick >= PREVIEW ? (
              '미리보기'
            ) : (
              'HTML 작성 중'
            )}
          </strong>
        </div>
      )}
      <div className={styles.folders}>
        <AppIcon app="files" size={80} />
        문제 자료
        <AppIcon app="files" size={80} />
        답안 작성
      </div>
      <div className={styles.dock}>
        <AppIcon app="files" size={48} />
        <AppIcon app="slack" size={48} />
        <SquareTerminal />
        <NotebookPen />
      </div>
    </div>
  );
}

function StudioScene({ tick }: { readonly tick: number }) {
  const sent = tick >= turns[1].send;
  const editing = tick >= WRITE;
  const file = editing ? OUTPUT : FILE;
  return (
    <div className={styles.studio}>
      <div className={styles.rail}>
        <Files />
        <Search />
        <GitBranch />
        <MessageSquare />
        <Settings />
      </div>
      <div className={styles.explorer}>
        <h3>탐색기</h3>
        <strong>
          <ChevronDown />
          문제 자료
        </strong>
        {[STATEMENT, FILE, OUTPUT, 'notes.md'].map((name) => (
          <div key={name} data-active={name === file}>
            {name === FILE ? <Table2 /> : <FileText />}
            {name}
          </div>
        ))}
      </div>
      <div className={styles.work}>
        <div className={styles.tabs}>
          <span data-active={!editing}>
            <Table2 />
            {FILE}
            <X />
          </span>
          <span data-active={editing}>
            <FileCode2 />
            {OUTPUT}
            <X />
          </span>
        </div>
        <div className={styles.editor} data-target="editor">
          <small>
            <FolderOpen /> 과제 <ChevronRight />
            {file}
          </small>
          {editing ? (
            <HtmlDocument tick={tick} />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>후보지</th>
                  <th>경유 노선</th>
                  <th>평균 도보</th>
                </tr>
              </thead>
              <tbody>
                {example.stops.map((stop, i) => (
                  <tr
                    key={stop.name}
                    data-exclude={i === 0 && sent}
                    data-best={i === 1 && tick >= turns[1].answer}
                  >
                    <td>{stop.name}</td>
                    <td>{stop.routes}</td>
                    <td>{stop.distance}m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className={styles.terminal}>
          <h3>
            <Terminal />
            터미널 <span>AI</span>
          </h3>
          <Exchange tick={tick} terminal />
          {tick >= SUBMIT + 7 && (
            <strong>
              <Check /> {OUTPUT} 제출 완료
            </strong>
          )}
        </div>
      </div>
      <Slack tick={tick} />
    </div>
  );
}

export function WorkspaceDemo() {
  const { ref, tick, playing, select, toggle } = useDemoClock(254);
  const [desktop, setDesktop] = useState(true);
  const step = STEPS.filter(({ start }) => tick >= start).length - 1;
  const submitted = tick >= SUBMIT + 7;
  return (
    <figure
      ref={ref}
      className={styles.demo}
      aria-label="버스 정류장 배치 문제 풀이 예시"
    >
      <div className={styles.stage}>
        <div className={styles.toolbar}>
          <strong>
            <FileText />
            {example.title}
          </strong>
          <div
            className={styles.switcher}
            role="group"
            aria-label="시연 화면 선택"
          >
            <button
              type="button"
              aria-pressed={desktop}
              onClick={() => setDesktop(true)}
            >
              <Monitor />
              Desktop
            </button>
            <button
              type="button"
              aria-pressed={!desktop}
              onClick={() => setDesktop(false)}
            >
              <Terminal />
              Studio
            </button>
          </div>
          <div className={styles.tools} aria-hidden="true">
            <span>
              <Clock3 />
              01:29:{59 - Math.floor(tick / 10)}
            </span>
            <b data-target="submit">
              {submitted ? '제출 완료' : '제출'}
              {submitted ? <Check /> : <ArrowUpRight />}
            </b>
          </div>
        </div>
        <div aria-hidden="true" className={styles.scene}>
          {desktop ? <DesktopScene tick={tick} /> : <StudioScene tick={tick} />}
        </div>
        <DemoCursor
          key={desktop ? 'desktop' : 'studio'}
          target={targetAt(tick)}
        />
      </div>
      <figcaption className={styles.controls}>
        {STEPS.map(({ show, label }, i) => (
          <button
            type="button"
            key={label}
            aria-pressed={i === step}
            onClick={() => select(show)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          aria-label={playing ? '풀이 시연 일시정지' : '풀이 시연 재생'}
          onClick={toggle}
        >
          {playing ? <Pause /> : <Play />}
        </button>
      </figcaption>
      <span className="visually-hidden">
        {FILE}의 데이터를 비교해 정류장 위치를 추천하는 시스템을 {OUTPUT}로
        만들어 주세요. {example.requirement} {example.correction}
      </span>
    </figure>
  );
}
