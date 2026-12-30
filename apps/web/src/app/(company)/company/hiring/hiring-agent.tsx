'use client';

import type { Assessment, HiringData } from '@project-c/contracts';
import {
  IconArrowUp,
  IconChevronDown,
  IconSparkles,
} from '@tabler/icons-react';
import { useState, useEffect, useRef } from 'react';
import s from './hiring-agent.module.css';

import { composeLink, mailRecipients } from './agent-mail';
import type { Turn } from './agent-run';
import { runBoardAgent } from './agent-server';
import { type Applicant, type Context, type Finding } from './agent-tools';
import type { Step } from '@/lib/hiring-plan';
type Props = Context & {
  org: string;
  job: HiringData['jobs'][number];
  manage: boolean;
  selectRanked: (ids: string[]) => void;
  reviewDraft: (draft: Assessment) => void;
  review: (p: Applicant, ids: string[], application?: boolean) => void;
  execute: (
    action: Step['action'],
    people: Applicant[],
    text?: string,
    destination?: string,
    batch?: Pick<
      Finding,
      | 'batchMemo'
      | 'remainingMemo'
      | 'rejectionIds'
      | 'afterMoveMail'
      | 'split'
      | 'details'
    >,
  ) => void;
  applyScore?: (score: number) => void;
};
const actions = {
  select: '보드에서 선택',
  move: 'AI 평가 이동 확인창 열기',
  interview: '면접 이동 검토',
  accept: '합격 처리 검토',
  invite: '평가 배정 열기',
  csv: 'CSV 다운로드',
  reject: '불합격 처리 검토',
  note: '메모 작성',
  none: '',
};
function CopyAnswer({
  text,
  title = '복사',
}: {
  text: string;
  title?: string;
}) {
  const [label, setLabel] = useState(title);
  return (
    <button
      className={s.apply}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel('복사됨');
        } catch {
          setLabel('직접 선택해 복사해 주세요');
        }
      }}
      onBlur={() => setLabel(title)}
    >
      {label}
    </button>
  );
}
export function MailEditor({
  initial,
  summary,
  addresses,
  recipientCount = 0,
}: {
  initial: { subject: string; body: string };
  summary: string;
  addresses: string[];
  recipientCount?: number;
}) {
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const simulate = recipientCount > 0 && !addresses.length;
  const [status, setStatus] = useState<'draft' | 'sending' | 'done'>('draft');
  useEffect(() => {
    if (status !== 'sending') return;
    const timer = window.setTimeout(() => setStatus('done'), 1500);
    return () => window.clearTimeout(timer);
  }, [status]);
  const count = recipientCount.toLocaleString('ko-KR') + '명';
  const href = composeLink(addresses, subject, body);
  return (
    <section className={s.result}>
      <p role="status">
        {simulate
          ? status === 'done'
            ? `${count}에게 모의 발송을 완료했어요.`
            : `모의 발송 · 대상 ${count}`
          : summary}
      </p>
      <div className={s.mailEditor}>
        <label>
          제목
          <input
            readOnly={status !== 'draft'}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </label>
        <label>
          본문
          <textarea
            readOnly={status !== 'draft'}
            rows={7}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </label>
      </div>
      <div className={s.mailActions}>
        {simulate && (
          <button
            type="button"
            className={s.simulate}
            disabled={status !== 'draft' || !subject.trim() || !body.trim()}
            onClick={() => setStatus('sending')}
          >
            {status === 'draft'
              ? `${count}에게 모의 발송`
              : status === 'sending'
                ? '모의 발송 중…'
                : '✓ 모의 발송 완료'}
          </button>
        )}
        {href && (
          <a href={href} className={s.apply}>
            메일 앱에서 작성
          </a>
        )}
        {!!addresses.length && (
          <CopyAnswer text={addresses.join(', ')} title="숨은참조 주소 복사" />
        )}
        <CopyAnswer text={subject} title="제목 복사" />
        <CopyAnswer text={body} title="본문 복사" />
      </div>
    </section>
  );
}

export function HiringAgent(props: Props) {
  const { org, job, people, applyScore, review, execute, manage } = props;
  const byId = new Map(people.map((p) => [p.id, p]));
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState('');
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    let frame = 0;
    function resize() {
      if (!el) return;
      const top = Math.max(20, el.getBoundingClientRect().top);
      el.style.setProperty('--panel-top', top + 'px');
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    }
    resize();
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, []);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    const el = log.current;
    const latest = el?.lastElementChild;
    if (el && latest)
      el.scrollTop +=
        latest.getBoundingClientRect().top -
        el.getBoundingClientRect().top -
        16;
  }, [turns, pending, open]);

  async function ask(value: string) {
    const question = value.trim();
    if (!question || request.current) return;
    setDraft('');
    const controller = new AbortController();
    request.current = controller;
    setPending(question);
    try {
      const results = await runBoardAgent(
        { ...props, stages: job.stages },
        job,
        org,
        question,
        turns,
        controller.signal,
        setProgress,
      );
      if (!controller.signal.aborted) {
        if (results.length === 1 && results[0].boardSelection) {
          if (manage) {
            if (results[0].ids.length) props.selectRanked(results[0].ids);
            else execute('select', []);
          } else
            results[0].summary = '현재 공고에서는 지원자를 선택할 수 없어요.';
        }
        setTurns((old) => [...old, { question, results }]);
        // 명시적인 이동 요청은 기존 확인창까지만 연다. 실제 변경은 HR이 확정한다.
        const move = results.length === 1 ? results[0] : undefined;
        if (move?.openApplication && !move.anonymous && move.ids.length === 1) {
          const person = byId.get(move.ids[0]);
          if (person) review(person, move.ids, true);
        }
        if (
          move?.previewAction &&
          !move.anonymous &&
          (manage || move.step.action === 'csv')
        ) {
          const targets = move.ids.flatMap((id) => byId.get(id) ?? []);
          if (targets.length && targets.length === move.ids.length)
            execute(
              move.step.action,
              targets,
              move.text,
              move.destination,
              move,
            );
        }
      }
    } catch {
      if (!controller.signal.aborted) {
        setTurns((old) => [
          ...old,
          {
            question,
            results: [],
            error: '응답을 받지 못했어요. 다시 시도해 주세요.',
          },
        ]);
        setDraft(question);
      }
    } finally {
      request.current = null;
      setPending('');
    }
  }
  function resultView(result: Finding, index: number) {
    const { step, summary, ids, details, text, table, listLimit = 5 } = result;
    if (
      (result.boardSelection && !result.mailDraft) ||
      (result.previewAction && result.step.action === 'csv')
    )
      return (
        <section className={s.result} key={index}>
          <p>{summary}</p>
        </section>
      );
    const rows = ids.flatMap((id) => byId.get(id) ?? []);
    if (result.split && !result.anonymous) {
      const { interviewIds, assessmentIds, reviewIds } = result.split;
      const current =
        rows.length === ids.length && rows.every((p) => p.stage === '서류');
      return (
        <section className={s.result} key={index}>
          <p>{summary}</p>
          {reviewIds.map((id) => {
            const p = byId.get(id);
            const detail = details.find((d) => d.id === id);
            return (
              p && (
                <button
                  key={id}
                  className={s.person}
                  onClick={() => review(p, reviewIds, true)}
                >
                  <b>{p.name}</b>
                  <span>{detail?.label}</span>
                  {detail?.evidence && (
                    <span className={s.evidence}>{detail.evidence}</span>
                  )}
                </button>
              )
            );
          })}
          {manage && result.previewAction && current && (
            <button
              className={s.apply}
              onClick={() =>
                execute('move', rows, undefined, undefined, result)
              }
            >
              면접 {interviewIds.length}명 · AI 평가 {assessmentIds.length}명
              이동 확인
            </button>
          )}
        </section>
      );
    }
    if (result.openApplication && !result.anonymous && ids.length === 1)
      return (
        <section className={s.result} key={index}>
          {rows.length ? (
            <button
              className={s.apply}
              onClick={() => review(rows[0], ids, true)}
            >
              {rows[0].name} 지원서 보기
            </button>
          ) : (
            '지원자를 찾지 못했습니다.'
          )}
        </section>
      );
    if (result.mailDraft && !result.anonymous) {
      if (rows.length !== ids.length)
        return <p key={index}>수신자 명단이 바뀌었어요. 다시 선택해 주세요.</p>;
      return (
        <MailEditor
          key={index}
          initial={result.mailDraft}
          summary={summary}
          recipientCount={manage ? rows.length : 0}
          addresses={manage ? mailRecipients(rows).addresses : []}
        />
      );
    }
    const individual =
      !result.anonymous &&
      rows.length === 1 &&
      details.length === 1 &&
      details[0].evidence &&
      !text &&
      step.action === 'none' &&
      !summary;
    if (individual)
      return (
        <section className={s.result} key={index}>
          <p>{details[0].evidence}</p>
          <button className={s.apply} onClick={() => review(rows[0], ids)}>
            {rows[0].name} 님 기록 보기
          </button>
        </section>
      );
    const reply =
      !text &&
      !result.anonymous &&
      !result.assessmentSubject &&
      !(details.length === 1 && details[0].evidence && !summary) &&
      !result.pipeline &&
      !result.draft &&
      !table &&
      summary &&
      step.action === 'none'
        ? result.reply
        : undefined;
    const show =
      !result.previewAction &&
      (step.show === 'list' ||
        step.show === 'compare' ||
        step.action !== 'none');
    const allowed = step.action === 'csv' || step.action === 'select' || manage;
    const canAct = rows.length > 0 && rows.length === ids.length;
    return (
      <section className={s.result} key={index}>
        {reply && (
          <>
            <p>{reply}</p>
            <details className={s.basis}>
              <summary>조회 기준과 집계</summary>
              <p>{summary}</p>
            </details>
          </>
        )}
        {!reply &&
          (step.show !== 'text' ||
            !text ||
            step.action !== 'none' ||
            (step.writer === 'draft' && step.from !== 'all' && !ids.length)) &&
          summary !== text &&
          (table ? (
            <>
              <p>
                {summary.split('\n').slice(0, -table.rows.length).join('\n')}
              </p>
              <div className={s.tableWrap}>
                <table className={s.stats}>
                  <thead>
                    <tr>
                      {table.head.map((cell) => (
                        <th scope="col" key={cell}>
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((cells, i) => (
                      <tr key={i}>
                        {cells.map((cell, j) => (
                          <td key={j}>{cell || '–'}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p>{summary}</p>
          ))}
        {show &&
          details.slice(0, listLimit).map(({ id, label, evidence }) => {
            const p = byId.get(id);
            return (
              p && (
                <button
                  className={s.person}
                  key={id}
                  onClick={() => review(p, ids, result.openApplication)}
                >
                  <b>{p.name}</b>
                  <span>{label}</span>
                  {evidence && <span className={s.evidence}>{evidence}</span>}
                </button>
              )
            );
          })}
        {show && rows.length > listLimit && (
          <button className={s.apply} onClick={() => review(rows[0], ids)}>
            {rows.length.toLocaleString('ko-KR')}명 지원서 보기
          </button>
        )}
        {text && <p>{text}</p>}
        {text && text !== summary && <CopyAnswer text={text} />}
        {result.draft && (
          <button
            className={s.apply}
            onClick={() => {
              if (result.draft) props.reviewDraft(result.draft);
            }}
          >
            문제와 채점 기준 검토
          </button>
        )}
        {canAct &&
          step.action !== 'none' &&
          (allowed ? (
            <button
              className={s.apply}
              onClick={() =>
                execute(step.action, rows, text, result.destination, result)
              }
            >
              {result.destination
                ? result.destination + ' 이동 대상 확인'
                : actions[step.action]}{' '}
              · {rows.length.toLocaleString('ko-KR')}명
            </button>
          ) : (
            <p>기업 구성원만 진행 중인 공고를 변경할 수 있어요.</p>
          ))}
        {!result.anonymous &&
          step.min != null &&
          step.metric === '서류' &&
          step.stage === '서류' &&
          step.max == null &&
          !step.take &&
          !step.role &&
          step.from === 'all' &&
          !step.who &&
          !step.state &&
          !step.memo &&
          applyScore && (
            <button className={s.apply} onClick={() => applyScore(step.min!)}>
              서류 필터 적용
            </button>
          )}
      </section>
    );
  }
  return (
    <aside
      ref={panel}
      className={s.agent}
      aria-label="AI Agent"
      data-open={open}
    >
      <div className={s.heading}>
        <IconSparkles size={19} aria-hidden />
        <strong>AI Agent</strong>
        <button
          type="button"
          aria-label={open ? 'AI Agent 접기' : 'AI Agent 열기'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <IconChevronDown size={18} />
        </button>
      </div>
      <div className={s.body}>
        <div ref={log} className={s.log} role="log" aria-label="AI Agent 대화">
          {turns.map((t, i) => (
            <div key={i}>
              <p className={s.question}>{t.question}</p>
              {t.error && <p>{t.error}</p>}
              {t.results.map(resultView)}
            </div>
          ))}
          {pending && (
            <div>
              <p className={s.question}>{pending}</p>
              <p role="status">{progress}…</p>
              <button
                className={s.apply}
                onClick={() => {
                  request.current?.abort();
                  setDraft(pending);
                }}
              >
                중단
              </button>
            </div>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void ask(draft);
          }}
        >
          <textarea
            aria-label="채용 관련 질문"
            placeholder="채용 업무를 요청하세요"
            rows={2}
            maxLength={2000}
            disabled={!!pending}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void ask(draft);
              }
            }}
          />
          <button
            aria-label="질문 보내기"
            disabled={!!pending || !draft.trim()}
          >
            <IconArrowUp size={18} />
          </button>
        </form>
      </div>
    </aside>
  );
}
