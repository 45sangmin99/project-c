'use client';
import '../ade/ade.css';
import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
  type CSSProperties,
} from 'react';
import {
  attemptReplay,
  replayNotes,
  workspaceFile,
  workspaceFileList,
} from '@project-c/contracts';
import { z } from 'zod';
import {
  IconChevronLeft,
  IconChevronRight,
  IconMessageCircle,
  IconFileText,
  IconFolder,
  IconMessageCheck,
  IconLayoutSidebar,
  IconLayoutSidebarRight,
} from '@tabler/icons-react';
import type { loadPersonalReview } from '@/lib/server/replays/personal';
import { BrandMark } from '../../ui/brand-mark';
import { AdeColumns } from '../ade/ade-columns';
import type { Column } from '../ade/ade-context';
import { ColumnTab } from '../ade/column-tab';
import { useSettings } from '../ade/settings';
import { MarkdownText } from '../ade/markdown';
import { CodeText } from '../ade/code-text';
import { FileIcon } from '../ade/file-icon';
import { api, attemptPath } from '../practice/api';
import { verdicts, verdictLabel, essayLabel } from './verdicts';

type Data = Awaited<ReturnType<typeof loadPersonalReview>>;
const results = z.object({
  done: z.boolean(),
  essay: replayNotes.shape.notes.element
    .omit({ turn: true, promptHighlight: true })
    .strip()
    .optional(),
  summary: z.string().optional(),
  notes: z.array(
    replayNotes.shape.notes.element
      .extend({
        mark: replayNotes.shape.notes.element.shape.mark.or(z.literal('—')),
        effect: z.string().optional(),
      })
      .strip(),
  ),
});
function useNotes({ attemptId, officeReview, steps }: Data) {
  const [state, set] = useState<{
    done: boolean;
    summary?: string;
    essay?: z.infer<typeof results>['essay'];
    notes: z.infer<typeof results>['notes'];
  }>({ done: false, notes: [] });
  useEffect(() => {
    if (!officeReview && steps.length < 2) return;
    const controller = new AbortController();
    const signal = controller.signal;
    const path = attemptPath(attemptId) + '/analysis/replay';
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    async function read() {
      try {
        const result = officeReview
          ? await api(path + '/turns', results, {}, undefined, signal)
          : {
              done: true,
              notes: (await api(path, attemptReplay, {}, undefined, signal))
                .notes,
            };
        if (signal.aborted) return;
        set(result);
        if (result.done) {
          clearTimeout(deadline);
          return;
        }
        failures = 0;
      } catch {
        if (signal.aborted) return;
        if (++failures >= 3) {
          clearTimeout(deadline);
          set((old) => ({ ...old, done: true }));
          return;
        }
      }
      timer = setTimeout(() => void read(), 2500);
    }
    const deadline = setTimeout(() => {
      set((old) => ({ ...old, done: true }));
      controller.abort();
      clearTimeout(timer);
    }, 195000);
    const key = 'review:' + attemptId;
    if (officeReview || sessionStorage.getItem(key) === 'open') {
      if (!officeReview) sessionStorage.removeItem(key);
      void read();
    }
    return () => {
      clearTimeout(deadline);
      controller.abort();
      clearTimeout(timer);
    };
  }, [attemptId, officeReview, steps.length]);
  return state;
}
const bar =
  'flex h-10.5 shrink-0 items-center gap-1 border-b border-(--ade-line) px-2.5';
const action =
  'grid size-8 shrink-0 place-items-center rounded-lg text-(--ade-muted) hover:bg-(--ade-hover) disabled:opacity-35';
const scroll =
  'min-h-0 flex-1 overflow-auto overscroll-contain p-5 [overflow-wrap:anywhere]';
function FilePanel({ data }: { readonly data: Data }) {
  const path = attemptPath(data.attemptId) + '/submission';
  const initial = data.steps[0].evidence.path;
  const [files, list] = useState([initial]);
  const [name, open] = useState(initial);
  const [text, display] = useState(data.blobs.submitted);
  useEffect(() => {
    const c = new AbortController();
    void api(path, workspaceFileList, undefined, undefined, c.signal)
      .then(({ files }) =>
        list([...new Set([initial, ...files.map((f) => f.path)])]),
      )
      .catch(() => {});
    return () => c.abort();
  }, [path, initial]);
  useEffect(() => {
    const c = new AbortController();
    if (name === initial) display(data.blobs.submitted);
    else {
      display('불러오는 중…');
      void api(
        path + '?path=' + encodeURIComponent(name),
        workspaceFile,
        undefined,
        undefined,
        c.signal,
      )
        .then((file) => {
          if (!c.signal.aborted) display(file.text);
        })
        .catch(() => {
          if (!c.signal.aborted) display('파일을 열 수 없어요.');
        });
    }
    return () => c.abort();
  }, [name, path, initial, data]);
  return (
    <>
      <div className={bar}>
        <FileIcon path={name} />
        <select
          aria-label="제출 파일"
          value={name}
          className="min-w-0 flex-1 truncate bg-(--ade-side)"
          onChange={(e) => open(e.target.value)}
        >
          {files.map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto p-4 font-mono text-(length:--ade-mono) leading-(--ade-mono-line)">
        <CodeText language={name.split('.').pop() ?? ''} text={text} />
      </pre>
    </>
  );
}
export function AdeReplay({
  data,
  initial,
}: {
  readonly data: Data;
  readonly initial: number;
}) {
  const { settings, theme } = useSettings();
  const { problem, steps } = data;
  const { notes, done, summary, essay } = useNotes(data);
  const [at, select] = useState(
    Number.isInteger(initial) && steps[initial - 1] ? initial - 1 : 0,
  );
  const [column, show] = useState<Column>('center');
  const [folded, fold] = useState({ left: false, right: false });
  const [files, setFiles] = useState(false);
  const [filter, limit] = useState(0);
  const [sessions, setSessions] = useState(true);
  const thread = useRef<HTMLDivElement>(null);
  const turns = useMemo(() => {
    const byTurn = new Map(notes.map((n) => [n.turn, n]));
    const seen = new Set<number>();
    return steps.map((s, i) => {
      const session = 'session' in s ? (s.session ?? 1) : 0;
      const note = session ? byTurn.get(i + 1) : essay;
      const returning = seen.has(session);
      seen.add(session);
      return {
        ...s,
        session,
        returning,
        ...note,
        effect: session ? byTurn.get(i + 1)?.effect : undefined,
        mark: note?.mark ?? (done && s.mark === '…' ? '보류' : s.mark),
      };
    });
  }, [steps, notes, done, essay]);
  const ids = [...new Set(turns.map((s) => s.session).filter(Boolean))];
  const sessionLabel = (id: number) =>
    turns.some((t) => t.session === id && 'staff' in t && t.staff)
      ? '담당자 대화 ' + id
      : '세션 ' + id;
  const visible = useMemo(
    () =>
      steps.flatMap((s, i) =>
        !filter || ('session' in s && s.session === filter) ? [i] : [],
      ),
    [steps, filter],
  );
  const pos = visible.indexOf(at);
  const current = turns[at];
  const verdict = verdicts.find((v) => v.mark === current.mark);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const active = thread.current
      ?.querySelector('[aria-current="step"]')
      ?.closest('section');
    const motion = active?.animate?.(
      [
        { opacity: 0.6, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 180, easing: 'ease-out' },
    );
    return () => motion?.cancel();
  }, [current.session, filter]);
  const jump = useCallback((i: number | undefined) => {
    if (i === undefined) return;
    select(i);
    const box = thread.current;
    const el = box?.querySelector<HTMLElement>('[data-index="' + i + '"]');
    if (box && el) box.scrollTop = el.offsetTop - 16;
  }, []);
  // 필터나 모바일 창을 바꾼 직후에만 맞춘다. 뒤늦게 이전 장면을 다시 선택하지 않는다.
  useLayoutEffect(() => {
    if (column !== 'center') return;
    const box = thread.current;
    const active = box
      ?.querySelector<HTMLElement>('[aria-current="step"]')
      ?.closest('section');
    if (box && active) box.scrollTop = active.offsetTop - 16;
  }, [filter, column]);
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.target instanceof HTMLSelectElement
      )
        return;
      const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (dir) {
        e.preventDefault();
        jump(visible[pos + dir]);
      }
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [visible, pos, jump]);
  const choose = (id: number) => {
    const i =
      !id || current.session === id
        ? at
        : turns.findIndex((t) => t.session === id);
    limit(id);
    select(i);
    show('center');
    if (filter === id) jump(i);
  };
  const left = (
    <>
      <div className={bar}>
        <ColumnTab isOn={!sessions} onSelect={() => setSessions(false)}>
          <IconFileText size={16} />
          문제
        </ColumnTab>
        <ColumnTab isOn={sessions} onSelect={() => setSessions(true)}>
          <IconMessageCircle size={16} />
          세션
        </ColumnTab>
      </div>
      {sessions ? (
        <div className={scroll + ' !p-3'}>
          {summary && (
            <section className="mb-4 border-b border-(--ade-line) px-3 pt-2 pb-5">
              <h2 className="mb-2 font-semibold">풀이 요약</h2>
              <p className="whitespace-pre-line leading-relaxed">{summary}</p>
            </section>
          )}
          {[0, ...ids].map((id) => {
            const group = turns.filter((t) => !id || t.session === id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => choose(id)}
                className="mb-1 flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left hover:bg-(--ade-hover) aria-pressed:bg-(--ade-raise)"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium">
                    {id ? sessionLabel(id) : '전체 흐름'}
                    {id > 0 && current.session === id && (
                      <span
                        aria-label="현재 세션"
                        className="size-2 rounded-full bg-(--ade-blue)"
                      />
                    )}
                  </span>
                  {id > 0 && (
                    <span className="block truncate text-(length:--ade-m) text-(--ade-muted)">
                      {group[0].prompt}
                    </span>
                  )}
                </span>
                <span className="text-(length:--ade-m) text-(--ade-muted)">
                  {group.length}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <article className={scroll}>
          <h2 className="mb-3 text-(length:--ade-xl) font-semibold">
            {problem.title}
          </h2>
          <MarkdownText readOnly text={problem.request} />
          {problem.sections.map((s, i) => (
            <section key={i} className="mt-6">
              <h3 className="mb-2 font-semibold">{s.title}</h3>
              {s.items.map((text, j) => (
                <div className="mb-2" key={j}>
                  <MarkdownText readOnly text={text} />
                </div>
              ))}
            </section>
          ))}
        </article>
      )}
    </>
  );
  const right = (
    <>
      <div className={bar}>
        <ColumnTab isOn={!files} onSelect={() => setFiles(false)}>
          <IconMessageCheck size={16} />
          풀이 복기
        </ColumnTab>
        <ColumnTab isOn={files} onSelect={() => setFiles(true)}>
          <IconFolder size={16} />
          제출 파일
        </ColumnTab>
      </div>
      {files ? (
        <FilePanel data={data} />
      ) : (
        <article
          key={at}
          className={scroll + ' space-y-4 leading-relaxed'}
          aria-live="polite"
        >
          {(current.session > 0 || current.mark !== '') && (
            <div className="flex items-center gap-2 font-semibold">
              <span
                className="rounded-md px-2 py-0.5 text-[#fff]"
                style={{ background: verdict?.color ?? '#59697d' }}
              >
                {current.mark}
              </span>
              {(current.session
                ? verdictLabel(current.mark, current.effect)
                : essayLabel(current.mark)) ??
                (current.mark === '…'
                  ? current.session
                    ? '대화 복기 준비 중'
                    : '제출 코드와 답안을 대조하고 있어요'
                  : '')}
            </div>
          )}
          {current.mark === '보류' && (
            <p role="status">
              복기를 불러오지 못했어요. 아래 내용은 참고용입니다.
            </p>
          )}
          {current.session > 0 &&
            current.mark === '…' &&
            'gradeEvidence' in current &&
            current.gradeEvidence && (
              <section>
                <h3 className="font-semibold">제출 당시 평가 근거</h3>
                <p>{current.gradeEvidence}</p>
              </section>
            )}
          {(current.mark !== '…' || !current.session) && (
            <>
              <h2 className="text-(length:--ade-title) leading-snug font-semibold">
                {current.title}
              </h2>
              <p className="whitespace-pre-wrap">{current.review}</p>
              {current.retry && (
                <div className="rounded-xl bg-(--ade-raise) p-4">
                  <h3 className="mb-2 font-semibold">
                    {current.mark === '!?'
                      ? '확인해 볼 실험'
                      : current.session
                        ? '이렇게 요청해 보세요'
                        : '다음 답안에서는'}
                  </h3>
                  {current.retry}
                </div>
              )}
            </>
          )}
          {'gradeEvidence' in current &&
            current.gradeEvidence &&
            current.gradeEvidence !== current.review && (
              <details>
                <summary>과제 평가 근거</summary>
                {current.gradeEvidence}
              </details>
            )}
          {'zeroReasons' in current &&
            current.zeroReasons.map(({ axis, count, gaps }) => (
              <details key={axis}>
                <summary className="cursor-pointer">{axis} 0점인 이유</summary>
                <p>
                  두 조건을 모두 충족한 항목이 {count}개 중 0개예요. 아래 조건의
                  근거를 확인하지 못했어요.
                </p>
                <ul className="list-disc pl-5">
                  {gaps.map((gap) => (
                    <li key={gap}>{gap}</li>
                  ))}
                </ul>
              </details>
            ))}
          {'trace' in current && (
            <>
              {!current.trace && (
                <>
                  <h3 className="font-semibold">기술</h3>
                  <p>{data.technical}</p>
                </>
              )}
              {current.trace && (
                <details>
                  <summary className="cursor-pointer text-(--ade-muted)">
                    평가 근거 보기
                  </summary>
                  {current.trace.map((line, i) => (
                    <p key={i} className="mt-3 whitespace-pre-line">
                      {line}
                    </p>
                  ))}
                </details>
              )}
            </>
          )}
        </article>
      )}
    </>
  );
  const center = (
    <>
      <div className={bar}>
        <button
          className={action + ' max-lg:hidden'}
          aria-label="문제와 세션 열고 닫기"
          onClick={() => fold({ ...folded, left: !folded.left })}
        >
          <IconLayoutSidebar size={18} />
        </button>
        <span className="truncate font-medium">
          {current.session ? sessionLabel(current.session) : '서술형 답안'}
        </span>
        <span className="flex-1" />
        <button
          className={action}
          aria-label="이전 장면"
          disabled={!pos}
          onClick={() => jump(visible[pos - 1])}
        >
          <IconChevronLeft size={17} />
        </button>
        <span className="text-(length:--ade-m) text-(--ade-muted) tabular-nums">
          {pos + 1} / {visible.length}
        </span>
        <button
          className={action}
          aria-label="다음 장면"
          disabled={pos === visible.length - 1}
          onClick={() => jump(visible[pos + 1])}
        >
          <IconChevronRight size={17} />
        </button>
        <button
          className={action + ' max-lg:hidden'}
          aria-label="복기와 파일 열고 닫기"
          onClick={() => fold({ ...folded, right: !folded.right })}
        >
          <IconLayoutSidebarRight size={18} />
        </button>
      </div>
      <div
        ref={thread}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-3 [overflow-wrap:anywhere]"
        onScroll={(e) => {
          const el = e.currentTarget;
          const line = el.scrollTop + Math.min(48, el.clientHeight * 0.25);
          const row = Array.from(
            el.querySelectorAll<HTMLElement>('[data-index]'),
          ).findLast((node) => node.offsetTop <= line);
          if (row) select(Number(row.dataset.index));
        }}
      >
        {visible.map((i) => {
          const s = turns[i];
          const v = verdicts.find((v) => v.mark === s.mark);
          const boundary =
            !filter && ids.length > 1 && s.session !== turns[i - 1]?.session;
          const span = 'promptHighlight' in s ? s.promptHighlight : undefined;
          return (
            <section
              data-index={i}
              key={i}
              className="mx-auto max-w-3xl py-5 last:min-h-[calc(100dvh-120px)]"
            >
              {boundary && (
                <div className="mb-6 flex items-center gap-3 text-(length:--ade-m) text-(--ade-muted) before:h-px before:flex-1 before:bg-(--ade-line) after:h-px after:flex-1 after:bg-(--ade-line)">
                  {s.session
                    ? sessionLabel(s.session) +
                      (s.returning ? ' · 복귀' : ' · 시작')
                    : '서술형 답안'}
                </div>
              )}
              {'question' in s && (
                <p className="mb-4 whitespace-pre-wrap">{s.question}</p>
              )}
              <div className="flex items-start justify-end gap-2">
                {(s.session > 0 || s.mark !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      jump(i);
                      setFiles(false);
                      fold({ ...folded, right: false });
                      show('right');
                    }}
                    aria-label={
                      i +
                      1 +
                      '번째 ' +
                      ((s.session
                        ? verdictLabel(s.mark, s.effect)
                        : essayLabel(s.mark)) ?? '복기 보기')
                    }
                    className="mt-1.5 grid size-7 shrink-0 place-items-center rounded-full text-(length:--ade-s) font-bold text-[#fff]"
                    style={{ background: v?.color ?? '#59697d' }}
                  >
                    {s.mark}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => jump(i)}
                  aria-current={at === i ? 'step' : undefined}
                  className="max-w-[85%] rounded-[16px] bg-(--ade-raise) px-3.5 py-2.5 text-left whitespace-pre-wrap transition-shadow aria-[current=step]:ring-2 motion-reduce:transition-none"
                  style={
                    {
                      '--tw-ring-color': v?.color ?? 'var(--ade-line-strong)',
                    } as CSSProperties
                  }
                >
                  {span ? (
                    <>
                      {s.prompt.slice(0, span[0])}
                      <strong>{s.prompt.slice(span[0], span[1])}</strong>
                      {s.prompt.slice(span[1])}
                    </>
                  ) : (
                    s.prompt
                  )}
                </button>
              </div>
              {'replies' in s &&
                s.replies?.map((reply, j) => (
                  <div key={j} className="mt-4">
                    {'staff' in s && s.staff ? (
                      <>
                        <strong>담당자</strong>
                        <p className="whitespace-pre-wrap">{reply}</p>
                      </>
                    ) : (
                      <MarkdownText readOnly text={reply} />
                    )}
                  </div>
                ))}
            </section>
          );
        })}
      </div>
    </>
  );
  return (
    <div
      data-ade=""
      data-theme={theme}
      style={
        {
          '--ade-text': settings.text,
          '--ade-code': settings.code,
        } as CSSProperties
      }
      className="flex h-dvh flex-col overflow-hidden bg-(--ade-bg) text-(length:--ade-l) leading-[1.6] font-[400] tracking-normal text-(--ade-ink) [&_h1]:text-(--ade-ink) [&_h2]:text-(--ade-ink) [&_h3]:text-(--ade-ink)"
    >
      <header className="flex min-h-12 shrink-0 items-center gap-3 border-b border-(--ade-line) bg-(--ade-side) px-4">
        <a
          href={data.exit}
          aria-label="풀이 결과로 돌아가기"
          className="flex items-center gap-1.5 text-(length:--ade-title) font-bold tracking-[-0.03em]"
        >
          <span className="contents [[data-theme=dark]_&]:[&_img]:invert">
            <BrandMark size={20} />
          </span>
          <span className="max-md:hidden">Sphinx</span>
        </a>
        <span className="h-5 w-px bg-(--ade-line-strong) max-lg:hidden" />
        <h1 className="min-w-0 flex-1 truncate text-(length:--ade-xl) font-semibold max-lg:hidden">
          {problem.title}
        </h1>
        <nav className="flex flex-1 items-center lg:hidden">
          {(['left', 'center', 'right'] as const).map((id, i) => (
            <ColumnTab key={id} isOn={column === id} onSelect={() => show(id)}>
              {['세션', '대화', '복기'][i]}
            </ColumnTab>
          ))}
        </nav>
        {data.partial && (
          <span className="text-(length:--ade-s) text-(--ade-warn)">
            일부 기록 미확인
          </span>
        )}
        <span className="text-(length:--ade-m) text-(--ade-muted) max-lg:hidden">
          {Object.entries(data.scores)
            .map(([key, value]) => key + ' ' + value)
            .join('　')}
        </span>
        <a
          href={data.exit}
          className="shrink-0 rounded-lg bg-(--ade-solid) px-3 py-1.5 text-(length:--ade-m) font-medium text-(--ade-on-solid)"
        >
          결과 보기
        </a>
      </header>
      <AdeColumns
        column={column}
        folded={folded}
        left={left}
        center={center}
        right={right}
        rightName="복기와 제출 파일"
      />
    </div>
  );
}
