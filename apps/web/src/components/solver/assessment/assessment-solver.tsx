'use client';

import type { WorkspaceAction } from '@project-c/contracts';
import { useEditorEvidence } from '../practice/editor-evidence';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Clock3,
  Flag,
  History,
  ListChecks,
  LogOut,
  MessageSquareText,
  RotateCcw,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/brand-mark';
import { idAnswerIssue } from '@project-c/contracts';
import type { PracticeLink } from '../practice/use-practice-link';
import { AssessmentFiles } from './assessment-files';
import { AssessmentAssist, type AskAssistant } from './assessment-assist';
import { AssessmentResizer } from './assessment-resizer';
import {
  assessmentLabels,
  parseResponseFiles,
  questionCount,
  responseFiles,
  type AssessmentSheet,
} from './assessment-sheet';
import s from './assessment-solver.module.css';

type Action = 'help' | 'clear' | 'submit' | 'result' | 'history' | 'exit';
type Draft = { values: string[]; csv: string; flagged: number[] };
type RecordCopy = { time: string; draft: Draft };
type Answers = ReturnType<typeof responseFiles>;
type PreviewProps = {
  exitHref: string;
  previewSwitcher: NonNullable<ReactNode>;
  onAsk?: AskAssistant;
  onSubmit: (answers: string[], files: Answers) => Promise<(boolean | null)[]>;
};
type AttemptProps = {
  previewSwitcher?: never;
  attemptId: string;
  clock: string;
  saving: boolean;
  blocked: boolean;
  notice?: ReactNode;
  link?: PracticeLink;
  onAsk?: PreviewProps['onAsk'];
  onAction?: (action: WorkspaceAction) => void;
  initialFiles?: Answers;
  onExit: () => void;
  onSubmit: (files: Answers) => void | Promise<void>;
  onDraftChange: (files: Answers, valid: boolean) => void;
};
type Props = {
  problem: AssessmentSheet;
  initialIndex?: number;
} & (PreviewProps | AttemptProps);

function ShortPrompt({ text }: { text: string }) {
  const example = /^(.*예시 )([A-Z](?:,[A-Z])*)\)$/.exec(text);
  return example ? (
    <>
      {example[1]}
      <code className={s.example}>{example[2]}</code>)
    </>
  ) : (
    text
  );
}

function Overlay({
  children,
  title,
  close,
  busy,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="sheet-action"
      className={s.dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2 id="sheet-action">{title}</h2>
        <button aria-label="닫기" disabled={busy} onClick={close}>
          <X size={19} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

const titles = {
  help: '풀이 안내',
  clear: '작성한 답안을 초기화할까요?',
  submit: '답안을 제출할까요?',
  result: '제출한 답안',
  history: '서술형 저장 기록',
  exit: '풀이 화면에서 나갈까요?',
};

export function AssessmentSolver(props: Props) {
  // 재접속은 같은 응시를 유지하되 재응시에는 이전 답안과 대화를 넘기지 않는다.
  const key =
    props.previewSwitcher == null
      ? 'attempt:' + props.attemptId
      : 'preview:' + props.problem.id;
  return <AssessmentContent key={key} {...props} />;
}

function AssessmentContent(props: Props) {
  const { problem, initialIndex = 0, previewSwitcher } = props;
  const live = props.previewSwitcher == null ? props : undefined;
  const preview = props.previewSwitcher != null ? props : undefined;
  const count = questionCount(problem);
  const professional = problem.assessment === 'professional';
  const knowledge = problem.assessment === 'knowledge';
  const short =
    problem.assessment === 'application' &&
    problem.answerFormat === 'id-list-v1';
  const written = problem.answerFormat === 'decision-v1';
  const csvRequired =
    professional && problem.submission.includes('corrected.csv');
  const storageKey = preview ? 'sphinx:assessment:' + problem.id : undefined;
  const empty = (): Draft => ({
    values: Array(count).fill(''),
    csv: '',
    flagged: [],
  });
  const [draft, setDraft] = useState<Draft>(() =>
    live?.initialFiles
      ? { ...parseResponseFiles(problem, live.initialFiles), flagged: [] }
      : empty(),
  );
  const [history, setHistory] = useState<RecordCopy[]>([]);
  const [saved, setSaved] = useState(true);
  const [index, setIndex] = useState(
    Number.isInteger(initialIndex) && initialIndex >= 0 && initialIndex < count
      ? initialIndex
      : 0,
  );
  const [action, setAction] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [marks, setMarks] = useState<(boolean | null)[]>();
  const browser = !!live && !live.link;
  const hasAssist = !knowledge && !!(preview || live?.link || live?.onAsk);
  const [assist, setAssist] = useState(hasAssist);
  const [attached, setAttached] = useState<string[]>([]);
  const [file, setFile] = useState('report.md');
  const [jump, setJump] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const jumpPosition = useRef<number | null>(null);
  const items = useRef<Array<HTMLElement | null>>([]);
  const { values, csv, flagged } = draft;
  const blocked = !!live?.blocked || busy;
  const readOnly = !!marks || blocked;
  const report = readOnly ? undefined : live?.onAction;
  const evidence = useEditorEvidence(report);
  const isAnswered = (answer: string, i: number, table: string) => {
    const choices = problem.questions[i]?.choices;
    return choices?.length
      ? choices.some((_, j) => answer === String(j + 1))
      : !!answer.trim() && (!csvRequired || !!table.trim());
  };
  const answered = values.map((answer, i) => isAnswered(answer, i, csv));
  const formatHints = values.map((v, i) =>
    short && i > 0 ? idAnswerIssue(v, i === 2) : '',
  );
  const done = answered.filter(Boolean).length;
  const questionType = (i: number) =>
    professional
      ? '서술형'
      : problem.questions[i].choices.length
        ? '객관식'
        : short
          ? '단답형'
          : written
            ? '서술형'
            : '주관식';
  const reportFiles = responseFiles(problem, values, csv);
  const choiceCount = marks?.filter((m) => m != null).length ?? 0;

  function go(i: number) {
    setIndex(i);
    const node = items.current[i],
      box = scroll.current;
    if (!node || !box) return;
    box.scrollTo({
      top:
        box.scrollTop +
        node.getBoundingClientRect().top -
        box.getBoundingClientRect().top -
        8,
      behavior: 'instant',
    });
    // 여러 문항이 한 화면에 들어와도 직접 선택한 번호를 유지한다.
    jumpPosition.current = box.scrollTop;
  }
  function top() {
    jumpPosition.current = null;
    scroll.current?.scrollTo({ top: 0, behavior: 'instant' });
    setIndex(0);
  }
  function syncIndex() {
    const box = scroll.current;
    if (!box) return;
    setJump(box.scrollTop > 80);
    if (jumpPosition.current === box.scrollTop) return;
    jumpPosition.current = null;
    const limit =
      box.getBoundingClientRect().top + Math.min(box.clientHeight * 0.32, 180);
    let current = 0;
    items.current.forEach((node, i) => {
      if (node && node.getBoundingClientRect().top <= limit) current = i;
    });
    if (
      box.scrollTop > 0 &&
      box.scrollHeight - box.scrollTop - box.clientHeight < 3
    )
      current = count - 1;
    setIndex(current);
  }

  // 미리보기만 이 탭에 보관한다. 실제 응시는 서버에서 복원한 답안을 최초 한 번만 읽는다.
  useEffect(() => {
    if (storageKey) {
      try {
        const previous = JSON.parse(
          sessionStorage.getItem(storageKey) ?? 'null',
        );
        if (
          previous?.draft?.values?.length === count &&
          Array.isArray(previous?.history)
        ) {
          setDraft(previous.draft);
          setHistory(previous.history);
          if (Array.isArray(previous.marks)) setMarks(previous.marks);
        }
      } catch {
        setSaved(false);
      }
    }
    if (window.matchMedia('(max-width: 960px)').matches) setAssist(false);
    if (index > 0) {
      const id = requestAnimationFrame(() => go(index));
      return () => cancelAnimationFrame(id);
    }
    // 최초에만 복원하고 문항 이동 중에는 현재 입력을 유지한다.
  }, [storageKey]);
  function changeDraft(next: Draft) {
    setDraft(next);
    // 문항 이동, 깃발 표시, 저장 기록 추가로는 작업 공간에 다시 쓰지 않는다.
    if (
      live &&
      (next.csv !== csv || next.values.some((value, i) => value !== values[i]))
    ) {
      setError('');
      live.onDraftChange(
        responseFiles(problem, next.values, next.csv),
        next.values.every((value, i) => isAnswered(value, i, next.csv)),
      );
    }
  }
  function store(next: Draft, records = history, score = marks) {
    if (live && blocked) return;
    changeDraft(next);
    setHistory(records);
    if (!storageKey) return;
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ draft: next, history: records, marks: score }),
      );
      setSaved(true);
    } catch {
      setSaved(false);
    }
  }
  function update(i: number, value: string) {
    const next = [...values];
    next[i] = value;
    store({ ...draft, values: next });
  }
  function flag(i: number) {
    store({
      ...draft,
      flagged: flagged.includes(i)
        ? flagged.filter((n) => n !== i)
        : [...flagged, i],
    });
  }
  function close() {
    setAction(undefined);
    setError('');
  }
  function reset() {
    if (blocked) return;
    evidence.finish();
    if (values.some(Boolean) || csv) report?.({ action: 'edit.discard' });
    changeDraft(empty());
    setHistory([]);
    setMarks(undefined);
    setFile('report.md');
    setAttached([]);
    if (storageKey) {
      try {
        sessionStorage.removeItem(storageKey);
        setSaved(true);
      } catch {
        setSaved(false);
      }
    }
    close();
    top();
  }
  async function submit() {
    evidence.finish();
    if (blocked || done < count) return;
    setBusy(true);
    setError('');
    try {
      if (live) {
        if (browser) close();
        await live.onSubmit(reportFiles);
        return;
      }
      if (!preview) return;
      const results = await preview.onSubmit(values, reportFiles);
      setMarks(results);
      store(draft, history, results);
      setAction('result');
    } catch {
      setError(
        '제출을 확인하지 못했어요. 작성한 답안은 유지돼요. 잠시 후 다시 시도해 주세요.',
      );
    } finally {
      setBusy(false);
    }
  }
  function questionTools(i: number) {
    return (
      <div className={s.tools}>
        <strong>
          {i + 1}. {questionType(i)}
        </strong>
        <button
          disabled={blocked}
          aria-pressed={flagged.includes(i)}
          onClick={() => flag(i)}
        >
          <Flag
            size={13}
            fill={flagged.includes(i) ? 'currentColor' : 'none'}
          />
          다시 풀 문제
        </button>
        {!professional && (
          <button onClick={top}>
            지문으로 이동
            <ArrowUp size={13} />
          </button>
        )}
        {marks?.[i] != null ? (
          <span data-pass={marks[i]}>{marks[i] ? '정답' : '오답'}</span>
        ) : answered[i] ? (
          <span data-pass>{marks ? '제출 완료' : '작성 완료'}</span>
        ) : null}
      </div>
    );
  }

  const viewer = problem.files.length > 0 && (
    <section className={s.viewer}>
      <h3>
        제공 자료 <small>{problem.files.length}</small>
      </h3>
      <AssessmentFiles
        files={problem.files}
        onView={(slot) => report?.({ action: 'material.open', slot })}
        attached={attached}
        onAttach={
          readOnly || !hasAssist
            ? undefined
            : (path) => {
                setAttached((paths) => [...new Set([...paths, path])]);
                setAssist(true);
              }
        }
      />
    </section>
  );

  const description = (
    <>
      <p>{problem.background}</p>
      {written && (
        <p>
          1·2번은 지침과 원본 수치만 사용하세요. 3번에서 정정 이력을 반영하세요.
          답은 문장으로 적으면 돼요.
        </p>
      )}
      {!!problem.rules.length && !knowledge && !written && (
        <ul>
          {problem.rules.map((rule, i) => (
            <li key={i}>{rule}</li>
          ))}
        </ul>
      )}
    </>
  );
  return (
    <main
      className={`personal-page ${s.exam}`}
      data-type={problem.assessment}
      data-open={assist && hasAssist}
      data-live={!!live}
      data-proctored={!!live?.link}
    >
      <div className={s.heading}>
        <header className={s.top}>
          <div className={s.brand}>
            <BrandMark size={24} />
            <b>Sphinx</b>
          </div>
          {previewSwitcher && <span className={s.preview}>미리보기</span>}
          <ChevronRight className={s.sep} size={17} />
          {previewSwitcher ? (
            <div className={s.switcher}>
              {previewSwitcher}
              <ChevronDown size={14} />
            </div>
          ) : (
            <span>{assessmentLabels[problem.assessment]}</span>
          )}
          <ChevronRight className={s.sep} size={17} />
          <h1>{problem.title}</h1>
          <div className={s.time}>
            <Clock3 size={15} />
            {live ? (
              <span role="timer" aria-label="남은 시간">
                {live.clock}
              </span>
            ) : (
              <>제한 시간 {problem.minutes}분</>
            )}
          </div>
          <button
            className={s.exit}
            disabled={busy}
            onClick={() => (live?.link ? live.onExit() : setAction('exit'))}
          >
            <LogOut size={15} />
            {previewSwitcher ? '미리보기 종료' : '나가기'}
          </button>
        </header>
        {live && (error || live.notice) && (
          <div className={s.notice} role="status">
            {error || live.notice}
          </div>
        )}
      </div>
      <nav aria-label="문항 목록" className={s.rail}>
        <button
          title="풀이 안내"
          aria-label="풀이 안내"
          onClick={() => setAction('help')}
        >
          <ListChecks size={21} />
        </button>
        {answered.map((value, i) => (
          <button
            key={i}
            aria-current={index === i ? 'step' : undefined}
            aria-label={
              i +
              1 +
              '번 ' +
              questionType(i) +
              (value ? ' 작성 완료' : ' 미작성') +
              (flagged.includes(i) ? ' 다시 풀 문제' : '')
            }
            onClick={() => go(i)}
            data-flag={flagged.includes(i)}
          >
            {i + 1}
            {flagged.includes(i) ? (
              <Flag size={14} fill="currentColor" />
            ) : (
              value && (
                <i data-wrong={marks?.[i] === false}>
                  {marks?.[i] === false ? <X size={11} /> : <Check size={11} />}
                </i>
              )
            )}
          </button>
        ))}
      </nav>
      <div className={s.bar}>
        {count > 1 && (
          <button
            aria-label="이전 문항"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            <ChevronLeft size={17} />
          </button>
        )}
        <strong>
          {index + 1}. {questionType(index)}
        </strong>
        <span>
          {index + 1} / {count}
        </span>
        {count > 1 && (
          <button
            aria-label="다음 문항"
            disabled={index === count - 1}
            onClick={() => go(index + 1)}
          >
            <ChevronRight size={17} />
          </button>
        )}
      </div>
      <div ref={scroll} onScroll={syncIndex} className={s.scroll}>
        <div className={s.paper} data-title={problem.title}>
          {professional ? (
            <>
              <section
                className={s.intro}
                ref={(node) => {
                  items.current[0] = node;
                }}
              >
                {questionTools(0)}
                <h2>평가 가이드라인</h2>
                <p>
                  제공된 자료로 내린 결론과 AI를 활용해 검증한 과정을 함께
                  평가합니다.
                </p>
                <div className={s.criteria}>
                  <div>
                    <b>01</b>
                    <span>
                      <strong>산출물의 정확성</strong>판단 기준과 계산 결과를
                      명확히 쓰고, 근거가 된 자료와 위치를 표시하세요.
                    </span>
                  </div>
                  <div>
                    <b>02</b>
                    <span>
                      <strong>AI 활용과 검증</strong>AI에 요청한 내용과 답변을
                      검산한 방법, 직접 바로잡은 부분을 설명하세요.
                    </span>
                  </div>
                </div>
                <details>
                  <summary>프롬프트 작성 예시</summary>
                  <p>
                    “
                    {problem.files.length
                      ? problem.files.map((f) => f.path).join(', ')
                      : '제공 자료'}
                    를 대조하고, 결론마다 근거와 원본 위치를 적어 줘. 확인할 수
                    없는 내용은 따로 표시해 줘.”
                  </p>
                </details>
                <h2>과제 상황</h2>
                {description}
                {problem.materials && !problem.files.length && (
                  <pre>{problem.materials}</pre>
                )}
                {viewer}
                <h2>수행할 작업</h2>
                <ol>
                  {problem.questions.map((q, i) => (
                    <li key={i}>{q.prompt}</li>
                  ))}
                </ol>
              </section>
              <section className={s.question}>
                <h2>최종 답안</h2>
                <p>{problem.submission}</p>
                <div className={s.files}>
                  {reportFiles.map((f) => (
                    <button
                      key={f.path}
                      aria-pressed={file === f.path}
                      onClick={() => setFile(f.path)}
                    >
                      {f.path}
                      {!!f.text && <Check size={14} />}
                    </button>
                  ))}
                </div>
                <textarea
                  key={file}
                  {...evidence.bind(
                    { slot: file === 'report.md' ? 0 : 1 },
                    file === 'report.md' ? values[0] : csv,
                  )}
                  className={s.report}
                  aria-label={file + ' 작성'}
                  readOnly={readOnly}
                  placeholder={
                    file === 'report.md'
                      ? '분석 결과, 판단 근거와 검증 과정을 작성하세요.'
                      : 'ID와 확정 건수를 쉼표로 구분해 한 줄씩 입력하세요.'
                  }
                  value={file === 'report.md' ? values[0] : csv}
                  maxLength={40000}
                  onChange={(e) =>
                    file === 'report.md'
                      ? update(0, e.target.value)
                      : store({ ...draft, csv: e.target.value })
                  }
                />
                <div className={s.counter}>
                  {(file === 'report.md'
                    ? values[0]
                    : csv
                  ).length.toLocaleString()}{' '}
                  / 40,000자
                </div>
              </section>
            </>
          ) : (
            <>
              <section className={s.intro}>
                <h2>
                  <span className={s.range}>1 ~ {count}</span>다음을 읽고 문제를
                  풀어주세요.
                </h2>
                {description}
                {viewer}
              </section>
              {problem.questions.map((question, i) => (
                <section
                  key={i}
                  className={s.question}
                  ref={(node) => {
                    items.current[i] = node;
                  }}
                  onFocus={() => setIndex(i)}
                >
                  {questionTools(i)}
                  {written && (
                    <p className={s.sourceHint}>
                      {i === 2
                        ? '정정 반영 · brief.pdf + evidence.png + events.txt'
                        : '정정 전 · brief.pdf + evidence.png'}
                    </p>
                  )}
                  <h3 id={'prompt-' + i}>
                    {short && i > 0 ? (
                      <ShortPrompt text={question.prompt} />
                    ) : (
                      question.prompt
                    )}
                  </h3>
                  {question.choices.length ? (
                    <fieldset
                      aria-labelledby={'prompt-' + i}
                      disabled={readOnly}
                    >
                      <legend>답을 하나 선택하세요.</legend>
                      {question.choices.map((option, j) => (
                        <label
                          key={j}
                          className={s.option}
                          data-checked={values[i] === String(j + 1)}
                        >
                          <input
                            type="radio"
                            name={'q-' + i}
                            value={j + 1}
                            checked={values[i] === String(j + 1)}
                            onChange={(e) => update(i, e.target.value)}
                          />
                          <span>{j + 1}</span>
                          {option}
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <>
                      <textarea
                        {...evidence.bind({ slot: i }, values[i])}
                        aria-labelledby={'prompt-' + i}
                        aria-invalid={formatHints[i] ? true : undefined}
                        aria-describedby={
                          formatHints[i] ? 'format-' + i : undefined
                        }
                        className={short ? s.shortAnswer : undefined}
                        rows={short ? 1 : undefined}
                        placeholder={
                          short
                            ? i === 1
                              ? 'ID 한 개만 입력하세요'
                              : 'ID를 쉼표로 구분해 입력하세요'
                            : written
                              ? i === 1
                                ? '제안한 곳의 자격과 원본 상위 두 곳의 지표값을 비교해 보세요.'
                                : '시각과 승인 상태를 확인한 뒤, 실제로 반영한 수치와 결론을 적어 보세요.'
                              : '답과 판단 근거를 입력하세요.'
                        }
                        value={values[i]}
                        onChange={(e) =>
                          update(
                            i,
                            short
                              ? e.target.value.replace(/[\r\n]+/g, ' ')
                              : e.target.value,
                          )
                        }
                        maxLength={short ? 64 : 8000}
                        readOnly={readOnly}
                      />
                      {short ? (
                        <div
                          id={'format-' + i}
                          className={s.formatHint}
                          role="status"
                        >
                          {formatHints[i]}
                        </div>
                      ) : (
                        <div className={s.counter}>
                          {values[i].length.toLocaleString()} / 8,000자
                        </div>
                      )}
                    </>
                  )}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
      {hasAssist && (
        <>
          {assist && (
            <button
              className={s.scrim}
              aria-label="도우미 닫기"
              onClick={() => setAssist(false)}
            />
          )}
          <aside className={s.assistant} hidden={!assist} inert={blocked}>
            <AssessmentResizer
              axis="width"
              label="에이전트 채팅창 너비 조절"
              min={282}
              maxViewport={0.45}
            />
            <AssessmentAssist
              key={problem.id}
              problem={problem}
              index={index}
              attached={attached}
              setAttached={setAttached}
              attemptId={live?.onAsk && !live.link ? live.attemptId : undefined}
              onAsk={props.onAsk}
              link={live?.link}
              onClose={() => setAssist(false)}
            />
          </aside>
        </>
      )}
      <div className={s.utilities}>
        {hasAssist && (
          <button
            title="AI 어시스트"
            aria-label="AI 어시스트"
            aria-pressed={assist}
            onClick={() => setAssist(!assist)}
          >
            <MessageSquareText size={20} />
          </button>
        )}
        <button
          title="풀이 안내"
          aria-label="평가 안내 열기"
          onClick={() => setAction('help')}
        >
          <BookOpen size={20} />
        </button>
        {jump && (
          <button
            title="지문으로 이동"
            aria-label="상단으로 이동"
            onClick={top}
          >
            <ArrowUp size={19} />
          </button>
        )}
      </div>
      <footer className={s.bottom}>
        <div className={s.progress} aria-live="polite">
          <span>
            {done} / {count}문항 {marks ? '제출' : '작성'}
          </span>
          <progress max={count} value={done} />
          {preview && (
            <small>{saved ? '이 탭에 저장됨' : '임시 저장 실패'}</small>
          )}
          {live && (
            <small>
              {live.notice
                ? '저장 확인 필요'
                : live.saving
                  ? '저장 중…'
                  : browser
                    ? '자동 저장됨'
                    : '작업 공간 연결됨'}
            </small>
          )}
        </div>
        {count > 1 && (
          <div className={s.pager}>
            <button disabled={index === 0} onClick={() => go(index - 1)}>
              <ChevronLeft size={16} />
              이전 문제
            </button>
            <button
              disabled={index === count - 1}
              onClick={() => go(index + 1)}
            >
              다음 문제
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <div className={s.actions}>
          {professional && (
            <button onClick={() => setAction('history')}>
              <History size={16} />
              저장 기록
            </button>
          )}
          <button disabled={blocked} onClick={() => setAction('clear')}>
            <RotateCcw size={15} />
            {marks ? '다시 풀기' : '초기화'}
          </button>
          <button
            className={s.primary}
            disabled={blocked}
            onClick={() => {
              if (live?.link && done === count) void submit();
              else setAction(marks ? 'result' : 'submit');
            }}
          >
            <ClipboardCheck size={16} />
            {marks ? '제출 확인' : '제출하기'}
          </button>
        </div>
      </footer>
      {action && (
        <Overlay key={action} title={titles[action]} close={close} busy={busy}>
          {action === 'help' && (
            <>
              <p>
                <CircleHelp size={16} /> {assessmentLabels[problem.assessment]}{' '}
                · {count}문항 · {problem.minutes}분
              </p>
              <p>
                {knowledge
                  ? '보기 중 하나를 선택하세요. ‘다시 풀 문제’를 누르면 문항 번호에 깃발이 표시돼요.'
                  : '자료를 클릭해 확대하거나 AI 어시스트에 첨부할 수 있어요.'}
              </p>
              <p>{problem.submission}</p>
              {browser && (
                <p>
                  답안은 자동 저장돼요. 나가도 시간은 계속 흐르며 마감 시
                  마지막으로 저장된 답안이 제출돼요.
                </p>
              )}
              {previewSwitcher && (
                <p>
                  미리보기에서는 응시 시간이 차감되지 않아요. 답안은 이 브라우저
                  탭에만 보관돼요.
                </p>
              )}
            </>
          )}
          {action === 'exit' && preview && (
            <>
              <p>
                {saved
                  ? '이 탭에서 다시 열면 작성한 답안이 유지돼요.'
                  : '저장되지 않은 내용은 사라질 수 있어요.'}
              </p>
              <div>
                <button onClick={close}>취소</button>
                <a className={s.primary} href={preview.exitHref}>
                  나가기
                </a>
              </div>
            </>
          )}
          {action === 'exit' && browser && (
            <>
              <p>
                답안을 저장하고 나갑니다. 남은 시간은 계속 줄어들며 마감 전까지
                이어 풀 수 있어요.
              </p>
              <div>
                <button onClick={close}>계속 풀기</button>
                <button
                  className={s.primary}
                  onClick={() => {
                    close();
                    live.onExit();
                  }}
                >
                  저장하고 나가기
                </button>
              </div>
            </>
          )}
          {action === 'clear' && (
            <>
              <p>이 문제에서 작성한 답안과 표시, 저장 기록이 사라져요.</p>
              <div>
                <button onClick={close}>취소</button>
                <button
                  className={s.primary}
                  onClick={reset}
                  disabled={blocked}
                >
                  초기화
                </button>
              </div>
            </>
          )}
          {action === 'history' && (
            <>
              {live && (
                <p>저장 기록은 이 화면을 닫거나 새로고침하면 사라져요.</p>
              )}
              <p>
                {history.length
                  ? '저장한 시점의 답안으로 돌아갈 수 있어요.'
                  : '현재 답안을 따로 남겨 두면 이전 버전으로 돌아갈 수 있어요.'}
              </p>
              {history.map((record, i) => (
                <button
                  className={s.snapshot}
                  key={i}
                  disabled={readOnly}
                  onClick={() => {
                    store(record.draft);
                    close();
                  }}
                >
                  {record.time} ·{' '}
                  {record.draft.values[0].slice(0, 35) || 'CSV 자료'}
                  <History size={15} />
                </button>
              ))}
              {!marks && (
                <div>
                  <button
                    disabled={blocked || (!values[0].trim() && !csv.trim())}
                    className={s.primary}
                    onClick={() =>
                      store(
                        draft,
                        [
                          {
                            time: new Date().toLocaleTimeString('ko-KR'),
                            draft,
                          },
                          ...history,
                        ].slice(0, 5),
                      )
                    }
                  >
                    현재 답안 저장
                  </button>
                </div>
              )}
            </>
          )}
          {action === 'submit' && (
            <>
              <p>
                {done} / {count}문항 작성 완료
              </p>
              {done < count ? (
                <p>
                  {csvRequired
                    ? '보고서와 정정표를 모두 작성해 주세요.'
                    : '답안을 작성하지 않은 문항이 있어요.'}
                </p>
              ) : short || written ? (
                <>
                  <p>
                    {written
                      ? '선택한 보기와 두 답란에 적은 내용이 제출돼요. 별도 파일은 필요 없어요.'
                      : '선택한 보기와 입력한 ID만 제출돼요. 풀이 과정은 필요 없어요.'}
                  </p>
                  {formatHints.map(
                    (hint, i) =>
                      hint && (
                        <p key={i} role="alert">
                          {i + 1}번 · {hint}
                        </p>
                      ),
                  )}
                  {previewSwitcher && (
                    <p>미리보기는 실제 성적에 반영되지 않아요.</p>
                  )}
                </>
              ) : (
                <p>
                  {reportFiles.map((f) => f.path).join(' · ')}
                  {previewSwitcher
                    ? ' 형식으로 미리볼 수 있어요. 실제 성적에는 반영되지 않아요.'
                    : ' 형식으로 제출됩니다.'}
                </p>
              )}
              {!!flagged.length && (
                <p>다시 풀 문제 · {flagged.map((i) => i + 1).join(', ')}번</p>
              )}
              {error && <p role="alert">{error}</p>}
              <div>
                <button disabled={busy} onClick={close}>
                  취소
                </button>
                {done < count ? (
                  <button
                    className={s.primary}
                    onClick={() => {
                      close();
                      if (professional) {
                        setFile(
                          values[0].trim() ? 'corrected.csv' : 'report.md',
                        );
                        scroll.current?.scrollTo({
                          top: scroll.current.scrollHeight,
                        });
                      } else go(answered.indexOf(false));
                    }}
                  >
                    미작성 답안으로
                  </button>
                ) : (
                  <button
                    className={s.primary}
                    disabled={blocked}
                    onClick={submit}
                  >
                    {busy ? '확인 중…' : '제출하기'}
                  </button>
                )}
              </div>
            </>
          )}
          {action === 'result' && preview && (
            <>
              {!!choiceCount && (
                <p>
                  {short && choiceCount > 1 ? '전체' : '객관식'} {choiceCount}
                  문항 중 {marks?.filter(Boolean).length}
                  문항 정답
                </p>
              )}
              {short && choiceCount === 1 && (
                <p>미리보기에서는 객관식만 채점해요.</p>
              )}
              {!short && !knowledge && previewSwitcher && (
                <p>미리보기에서는 서술 답안을 채점하지 않아요.</p>
              )}
              {short || written
                ? values.map((value, i) => (
                    <p key={i}>
                      {i + 1}번 · {value}
                      {i === 0 ? '번 보기' : ''}
                    </p>
                  ))
                : reportFiles.map((f) => (
                    <details key={f.path} open>
                      <summary>{f.path}</summary>
                      <pre>{f.text}</pre>
                    </details>
                  ))}
              <div>
                <button onClick={close}>내 답안 보기</button>
                <a href={preview.exitHref} className={s.primary}>
                  나가기
                </a>
              </div>
            </>
          )}
        </Overlay>
      )}
    </main>
  );
}
