'use client';
import { useEffect, useState, useRef } from 'react';
import { ArrowLeft, Download, Send } from 'lucide-react';
import { getOperatorReply } from '../../operator-reply';
import { analyze } from './analyze';
import type { Scenario } from '../1024/scenario';
import type { Task } from '../catalog';
import { readDraft, writeDraft } from '../progress';
import type { Draft } from '../progress';
import s from './practice.module.css';

export function Practice({
  task,
  scenario,
}: {
  task: Task;
  scenario: Scenario;
}) {
  const [draft, setDraft] = useState<Draft>({
    answer: '',
    submitted: false,
    log: [],
  });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [channel, setChannel] = useState(
    task.id === 'brief' ? '운영팀' : '모의 AI',
  );
  const [question, setQuestion] = useState('');
  const [file, setFile] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    try {
      setDraft(readDraft(task.id));
    } catch {
      setError(true);
    }
    setReady(true);
  }, [task.id]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [draft.log]);
  function update(next: Draft) {
    setDraft(next);
    if (!error)
      try {
        writeDraft(task.id, next);
      } catch {
        setError(true);
      }
  }
  function ask() {
    if (!ready || draft.submitted || !question.trim()) return;
    const prev = draft.log.filter((t) => t.who === '운영팀').at(-1);
    const reply =
      channel === '운영팀'
        ? getOperatorReply(question, prev?.reply)
        : analyze(question, scenario);
    update({
      ...draft,
      log: [...draft.log, { question, reply, who: channel }],
    });
    setQuestion('');
  }
  const resource = scenario.resources[file];
  return (
    <main className={'wrap ' + s.main}>
      <a href="/problems">
        <ArrowLeft size={17} />
        연습 문제
      </a>
      <p className={s.tag}>
        {task.type} · 권장 {task.minutes}분
      </p>
      <h1>{task.title}</h1>
      {error && (
        <p role="alert">
          이 브라우저에서 답안을 저장할 수 없습니다. 나가기 전에 답안을 복사해
          주세요.
        </p>
      )}
      <div className={s.grid}>
        <section>
          <p>{task.prompt}</p>
          <h2>원본 자료</h2>
          <div className={s.tools}>
            <select
              aria-label="자료 선택"
              value={file}
              onChange={(e) => setFile(Number(e.target.value))}
            >
              {scenario.resources.map((r, i) => (
                <option key={r.file} value={i}>
                  {r.name} · {r.file}
                </option>
              ))}
            </select>
            <a href={'/game-ops/' + resource.file} download>
              <Download size={16} />
              다운로드
            </a>
          </div>
          <pre tabIndex={0}>{resource.content}</pre>
          <h2>풀이 기록</h2>
          <div className={s.log} ref={log} role="log">
            {draft.log.map((turn, i) => (
              <div key={i}>
                <b>나</b>
                <p>{turn.question}</p>
                <b>{turn.who}</b>
                <p>{turn.reply}</p>
              </div>
            ))}
            {!draft.submitted && (
              <small>
                {channel === '운영팀'
                  ? '김운영 님에게 평소 조사 절차와 최근 사례를 물어보세요.'
                  : '계정 이름이나 비교할 항목을 입력하면 제공 자료에서 계정별 수치를 집계합니다.'}
              </small>
            )}
            {draft.submitted && !draft.log.length && (
              <p>대화 기록이 없습니다.</p>
            )}
          </div>
          {!draft.submitted && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                ask();
              }}
            >
              <select
                aria-label="대화 상대"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
              >
                <option>운영팀</option>
                <option>모의 AI</option>
              </select>
              <input
                aria-label="질문"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="질문 입력"
              />
              <button
                aria-label="질문 보내기"
                disabled={!ready || !question.trim()}
              >
                <Send size={18} />
              </button>
            </form>
          )}
        </section>
        <section className={s.answer}>
          <h2>내 답안</h2>
          <p>{task.output}</p>
          <textarea
            aria-label="내 답안"
            placeholder="판단의 근거와 결론을 적어 주세요."
            value={draft.answer}
            readOnly={draft.submitted || !ready}
            onChange={(e) => update({ ...draft, answer: e.target.value })}
          />
          {draft.submitted ? (
            <>
              <h2>해설</h2>
              <p>{task.guide}</p>
              <ul>
                {task.checks.map((check) => (
                  <li key={check}>{check}</li>
                ))}
              </ul>
              <div className={s.tools}>
                <button onClick={() => update({ ...draft, submitted: false })}>
                  답안 수정
                </button>
                <a href="/problems">목록으로</a>
              </div>
            </>
          ) : (
            <div className={s.tools}>
              <small>{ready && !error ? '이 브라우저에 자동 저장' : ''}</small>
              <button
                className="btn primary"
                disabled={!draft.answer.trim() || !ready}
                onClick={() => update({ ...draft, submitted: true })}
              >
                제출하고 해설 보기
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
