'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  Clock3,
  Download,
  MessageCircle,
  Pause,
  Play,
  Paperclip,
} from 'lucide-react';
import { Brief, DownloadFile, INITIAL_ZIP, Viewer } from './materials';
import { clearProject, download, GetProject, Project } from './project';
import {
  CHANGE_FILE,
  getQuestions,
  INITIAL_FILES,
  isReleased,
  LIMIT,
  readSession,
  replyTo,
  sessionSchema,
  STORAGE_KEY,
  UPDATE_MESSAGE,
} from './scenario';
import type { Session } from './scenario';
import styles from './workspace.module.css';

const TABS = ['업무 요청서', '자료 보기', '내 작업물', '협업 메모'] as const;
type Tab = (typeof TABS)[number];
function clock(seconds: number) {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((value) => String(value).padStart(2, '0'))
    .join(':');
}

function transcript(work: Session) {
  return work.turns
    .map((turn) =>
      [turn.question && '나　' + turn.question, '박지현　' + turn.reply]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}

type ChatProps = {
  work: Session;
  ask: (question: string) => void;
  disabled: boolean;
  openFile: (file: string) => void;
};
function Chat({ work, ask, disabled, openFile }: ChatProps) {
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [work.turns]);
  return (
    <aside className={styles.chat} id="manager">
      <div className={styles.contact}>
        <span>박</span>
        <div>
          <strong>박지현 매니저</strong>
          <small>커머스 운영팀</small>
        </div>
        <small>모의 대화</small>
      </div>
      <div
        className={styles.feed}
        ref={log}
        role="log"
        aria-label="박지현 매니저 대화"
      >
        <p>
          안녕하세요, 운영팀 박지현입니다. 방금 창고에서 검수표를 받았어요.
          어디부터 말씀드릴까요?
        </p>
        {work.turns.map((turn, i) => (
          <div key={i}>
            {turn.question ? (
              <p className={styles.mine}>{turn.question}</p>
            ) : (
              <small>오후 2시 20분</small>
            )}
            <p>{turn.reply}</p>
            {!turn.question && (
              <button
                className={styles.link}
                onClick={() => openFile(CHANGE_FILE)}
              >
                <Paperclip size={15} />
                {CHANGE_FILE}
              </button>
            )}
          </div>
        ))}
      </div>
      {!work.turns.length && (
        <button
          disabled={disabled}
          className={styles.suggestion}
          onClick={() => ask('평소에는 이 업무를 어떻게 처리하세요?')}
        >
          평소에는 이 업무를 어떻게 처리하세요?
        </button>
      )}
      <form
        className={styles.compose}
        onSubmit={(e) => {
          e.preventDefault();
          const q = new FormData(e.currentTarget).get('question');
          if (typeof q === 'string' && q.trim()) {
            ask(q.trim());
            e.currentTarget.reset();
          }
        }}
      >
        <input
          name="question"
          aria-label="박지현에게 질문"
          placeholder="업무에 관해 질문하세요"
          required
          maxLength={400}
          disabled={disabled}
        />
        <button
          className={styles.primary}
          aria-label="질문 보내기"
          disabled={disabled}
        >
          <ArrowUp size={18} />
        </button>
      </form>
    </aside>
  );
}

type ReviewProps = {
  work: Session;
  change: (patch: Partial<Session>) => void;
  restart: () => void;
};
function Review({ work, change, restart }: ReviewProps) {
  const done = work.phase === 'done';
  const questions = getQuestions(work);
  const hasProject = Boolean(work.archive || work.source.trim());
  function exportRecord() {
    const responses = questions
      .map((question, i) => '## ' + question + '\n\n' + work.answers[i])
      .join('\n\n');
    download(
      '1025-제출기록.md',
      [
        '# 쇼핑몰 배송 지연 대응 도구',
        '작업 시간 ' + clock(work.elapsed),
        '## 협업 메모',
        work.notes,
        '## 운영팀과의 대화',
        transcript(work),
        responses,
      ].join('\n\n'),
    );
  }
  return (
    <article className={styles.review}>
      <span className={styles.kicker}>
        1025　 /　 쇼핑몰 배송 지연 대응 도구
      </span>
      <h1>
        {done
          ? '풀이 기록'
          : work.elapsed === LIMIT
            ? '작업 시간이 끝났습니다'
            : '제출 후 질문'}
      </h1>
      <p>
        {done
          ? '답변과 작업물은 이 브라우저에 저장됩니다.'
          : '세 질문에 직접 답하세요. 작업 시간은 더 이상 차감되지 않습니다.'}
      </p>
      {hasProject ? (
        <GetProject work={work} />
      ) : (
        <p>마감 전에 저장한 작업물이 없습니다.</p>
      )}
      <details>
        <summary>협업 메모와 담당자 대화</summary>
        <p className={styles.copy}>
          {[work.notes, transcript(work)].join('\n\n')}
        </p>
      </details>
      {questions.map((q, i) => (
        <label key={q}>
          <strong>
            {i + 1}. {q}
          </strong>
          {done ? (
            <p className={styles.copy}>{work.answers[i]}</p>
          ) : (
            <textarea
              rows={4}
              value={work.answers[i]}
              onChange={(e) =>
                change({
                  answers: work.answers.map((old, j) =>
                    i === j ? e.target.value : old,
                  ),
                })
              }
            />
          )}
        </label>
      ))}
      {done && (
        <section>
          <h3>제출물 다시 확인하기</h3>
          <p>
            운영팀에 물어본 내용이 어느 기능에 반영됐나요? 주문 한 건을 골라
            변경 자료를 적용하기 전후로 실행하고, 실제 결과를 원본 기록과 비교해
            보세요.
          </p>
          <div className={styles.row}>
            <a
              href={INITIAL_ZIP}
              download="1025_초기자료.zip"
              className={styles.link}
            >
              초기 자료 ZIP
            </a>
            <DownloadFile name={CHANGE_FILE} />
          </div>
        </section>
      )}
      <div className={styles.row}>
        {done ? (
          <>
            <button className={styles.secondary} onClick={restart}>
              다시 풀기
            </button>
            <button className={styles.primary} onClick={exportRecord}>
              기록 내려받기
            </button>
          </>
        ) : (
          <button
            className={styles.primary}
            disabled={!work.answers.every((answer) => answer.trim())}
            onClick={() => {
              change({ phase: 'done' });
              window.scrollTo(0, 0);
            }}
          >
            답변 제출
          </button>
        )}
      </div>
    </article>
  );
}

export function Workspace() {
  const [work, setWork] = useState<Session>(() => sessionSchema.parse({}));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [tab, setTab] = useState<Tab>('업무 요청서');
  const [file, setFile] = useState(INITIAL_FILES[0]);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(0);
  const isActive = ready && !paused && work.phase === 'work';

  useEffect(() => {
    try {
      const saved = readSession();
      setWork(saved);
      setElapsed(saved.elapsed);
    } catch {
      setError(
        '이전 기록을 읽지 못했습니다. 새로 시작하려면 다시 풀기를 선택하세요.',
      );
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!isActive) {
      return;
    }
    started.current = Date.now() - work.elapsed * 1000;
    function tick() {
      const seconds = Math.min(
        LIMIT,
        Math.max(0, Math.floor((Date.now() - started.current) / 1000)),
      );
      setElapsed(seconds);
    }
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [isActive, work.elapsed]);

  useEffect(() => {
    if (!ready || error) {
      return;
    }
    function save() {
      try {
        const time = isActive
          ? Math.min(
              LIMIT,
              Math.max(0, Math.floor((Date.now() - started.current) / 1000)),
            )
          : work.elapsed;
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ ...work, elapsed: time }),
        );
      } catch {
        setError(
          '브라우저에 자동 저장하지 못했습니다. 작업물을 먼저 내려받으세요.',
        );
      }
    }
    save();
    if (!isActive) {
      return;
    }
    const timer = window.setInterval(save, 15000);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [ready, error, work, isActive]);

  function change(patch: Partial<Session>) {
    setWork((prev) => ({ ...prev, ...patch }));
  }
  function openFile(name: string) {
    setFile(name);
    setTab('자료 보기');
  }
  function release() {
    setWork((prev) =>
      prev.updated
        ? prev
        : {
            ...prev,
            updated: true,
            turns: [
              ...prev.turns,
              { question: '', reply: UPDATE_MESSAGE, time: elapsed },
            ],
          },
    );
  }
  useEffect(() => {
    if (!isActive) {
      return;
    }
    if (!work.updated && isReleased(work, elapsed)) {
      release();
    }
    if (elapsed >= LIMIT) {
      change({ phase: 'reflect', elapsed: LIMIT });
    }
  }, [elapsed, isActive, work.updated]);

  function ask(question: string) {
    const reply = replyTo(
      question,
      work.turns.at(-1)?.reply ?? '',
      work.updated,
    );
    change({ turns: [...work.turns, { question, reply, time: elapsed }] });
  }
  function restart() {
    if (
      !window.confirm(
        '이 문제의 작업물과 대화, 답변을 지우고 처음부터 시작할까요?',
      )
    ) {
      return;
    }
    if (work.archive) {
      void clearProject().catch(() =>
        setError('이전 ZIP을 삭제하지 못했습니다.'),
      );
    }
    setElapsed(0);
    setWork(sessionSchema.parse({}));
    setTab('업무 요청서');
    setFile(INITIAL_FILES[0]);
    setPaused(false);
    setError('');
  }
  function submit() {
    if (!work.archive && !work.source.trim()) {
      setTab('내 작업물');
      return;
    }
    if (!work.notes.trim()) {
      setTab('협업 메모');
      return;
    }
    if (
      window.confirm(
        '작업물을 확정하고 세 질문에 답할까요? 이후에는 작업물을 수정할 수 없습니다.',
      )
    ) {
      change({ phase: 'reflect', elapsed });
      window.scrollTo(0, 0);
    }
  }
  const missing =
    !work.source.trim() && !work.archive
      ? '작업물 첨부'
      : !work.notes.trim()
        ? '협업 메모 작성'
        : '제출하기';
  if (!ready) {
    return <main className={styles.page}>자료를 준비하고 있습니다.</main>;
  }
  return (
    <main className={styles.page}>
      {error && (
        <p role="alert">
          {error} <button onClick={restart}>다시 풀기</button>
        </p>
      )}
      {work.phase !== 'work' ? (
        <Review work={work} change={change} restart={restart} />
      ) : (
        <>
          <div className={styles.top}>
            <h1>
              <span>1025</span> 쇼핑몰 배송 지연 대응 도구
            </h1>
            <div className={styles.actions}>
              <button
                className={styles.secondary}
                onClick={() => {
                  if (!paused) {
                    change({ elapsed });
                  }
                  setPaused(!paused);
                }}
                aria-label={paused ? '계속 풀기' : '일시 정지'}
              >
                <Clock3 size={17} />
                {clock(LIMIT - elapsed)}
                {paused ? <Play size={14} /> : <Pause size={14} />}
              </button>
              {!work.updated ? (
                <button
                  className={styles.primary}
                  disabled={!isActive}
                  onClick={release}
                >
                  1차안 완료
                </button>
              ) : (
                <button
                  className={styles.primary}
                  disabled={!isActive}
                  onClick={submit}
                >
                  {missing}
                </button>
              )}
            </div>
          </div>
          {paused ? (
            <div className={styles.review}>
              <h2>잠시 멈췄습니다</h2>
              <p>남은 시간 {clock(LIMIT - elapsed)}</p>
              <button
                className={styles.primary}
                onClick={() => setPaused(false)}
              >
                계속 풀기
              </button>
            </div>
          ) : (
            <>
              {work.updated && (
                <div role="status" className={styles.notice}>
                  <strong>14:20</strong>박지현 매니저가 변경 자료를 보냈습니다.
                  <button
                    className={styles.link}
                    onClick={() => openFile(CHANGE_FILE)}
                  >
                    열기
                  </button>
                  <DownloadFile name={CHANGE_FILE} />
                </div>
              )}
              <div className={styles.grid}>
                <section className={styles.desk}>
                  <nav aria-label="작업 공간" className={styles.tabs}>
                    {TABS.map((label) => (
                      <button
                        aria-pressed={tab === label}
                        onClick={() => setTab(label)}
                        key={label}
                      >
                        {label}
                      </button>
                    ))}
                    <a href="#manager" aria-label="담당자 대화로 이동">
                      <MessageCircle size={17} />
                    </a>
                  </nav>
                  {tab === '업무 요청서' && (
                    <Brief openFile={openFile} updated={work.updated} />
                  )}
                  {tab === '자료 보기' && (
                    <Viewer
                      key={file}
                      name={file}
                      updated={work.updated}
                      onSelect={openFile}
                    />
                  )}
                  {tab === '내 작업물' && (
                    <Project work={work} change={change} disabled={!isActive} />
                  )}
                  {tab === '협업 메모' && (
                    <div className={styles.editor}>
                      <div className={styles.row}>
                        <h3>AGENTS.md</h3>
                        <button
                          className={styles.link}
                          disabled={!work.notes.trim()}
                          onClick={() => download('AGENTS.md', work.notes)}
                        >
                          <Download size={16} />
                          내려받기
                        </button>
                      </div>
                      <p>
                        해결할 업무를 정한 근거와 AI에게 맡긴 일, 직접
                        검증하거나 바꾼 부분을 주문 사례와 함께 적어 주세요.
                        확인하지 못한 부분도 남겨 주세요.
                      </p>
                      <textarea
                        aria-label="협업 메모"
                        value={work.notes}
                        onChange={(e) => change({ notes: e.target.value })}
                        placeholder="박지현 님에게 물어보고 달라진 점은…"
                      />
                    </div>
                  )}
                </section>
                <Chat
                  work={work}
                  ask={ask}
                  disabled={!isActive}
                  openFile={openFile}
                />
              </div>
              <footer className={styles.foot}>
                <span>
                  {!error && (
                    <>
                      <Check size={15} />이 브라우저에 자동 저장
                    </>
                  )}
                </span>
                <span>
                  {work.updated
                    ? '추가 자료를 확인한 뒤 웹앱과 협업 메모를 제출하세요.'
                    : '1차안을 마치거나 80분이 지나면 다음 단계가 열립니다.'}
                </span>
                <a
                  href={INITIAL_ZIP}
                  download="1025_초기자료.zip"
                  className={styles.link}
                >
                  <Download size={16} />
                  초기 자료 ZIP
                </a>
              </footer>
            </>
          )}
        </>
      )}
    </main>
  );
}
