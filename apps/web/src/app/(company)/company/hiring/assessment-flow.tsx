import { useEffect, useRef, useState } from 'react';
import {
  assessmentSchema,
  type Assessment,
  type HiringData,
} from '@project-c/contracts';
import { AssessmentBuilder } from '@/components/company/builder/assessment-builder';
import { blankAssessment } from '@/components/company/assessment/examples';
import { IconPlus } from '@tabler/icons-react';
import { IconX, IconChevronRight } from '@tabler/icons-react';
import { ScrollItems } from './scroll-items';
import s from './assessment-flow.module.css';

type Person = HiringData['people'][number];
import {
  phases,
  canRemind,
  canSendAt,
  localDate,
  type Flow,
  type Entry,
} from './assessment-session';
import { developerResult, skills, weights, task } from './developer-results';
import { DeveloperEvidence } from './developer-evidence';
export function AssessmentFlow({
  opening,
  storageKey,
  exam,
  people,
  flow,
  entries,
  send,
  remind,
  confirmInterview,
  close,
}: {
  opening: HiringData['jobs'][number];
  storageKey: string;
  exam: string;
  people: Person[];
  flow: Flow;
  entries: Map<string, Entry>;
  send: (start: string, end: string, examName: string, examId: string) => void;
  remind: (ids: string[]) => void;
  confirmInterview: (ids: string[]) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start, setStart] = useState(() => localDate(1));
  const [end, setEnd] = useState(() => localDate(4));
  const [draft, build] = useState<Assessment>();
  const [plans, storePlans] = useState<Assessment[]>(() => {
    try {
      return assessmentSchema
        .array()
        .parse(JSON.parse(sessionStorage.getItem(storageKey) ?? '[]'));
    } catch {
      return [];
    }
  });
  const [selected, choose] = useState(plans.at(-1)?.id ?? 'original');
  const plan = plans.find((item) => item.id === selected);
  function create() {
    const initial = blankAssessment('local-' + crypto.randomUUID(), new Date());
    const role = opening.title
      .replace(/^\[.*?\]\s*(?:\d{4}\s*)?/, '')
      .replace(/\s*채용$/, '');
    build({
      ...initial,
      deadline: end.slice(0, 10),
      jobRole: role,
      jobDescription: opening.description,
      idealCandidate: opening.idealCandidate,
      title: role + ' 실무 평가',
    });
  }
  function link(value: Assessment) {
    const updated = [...plans, value];
    storePlans(updated);
    choose(value.id);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      notify('현재 창에서만 사용할 수 있습니다.');
    }
    setEnd(value.deadline + 'T' + (end.slice(11) || '18:00'));
    build(undefined);
    dialog.current?.scrollTo(0, 0);
  }
  const [results, showResults] = useState(flow.mode === 'results');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [notice, notify] = useState('');
  const [report, view] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const submitted = people.flatMap((p) => {
    const entry = entries.get(p.id);
    return entry ? [{ ...p, entry }] : [];
  });
  const first = submitted[0]?.entry;
  const commonPeriod =
    first &&
    submitted.every(
      ({ entry }) => entry.start === first.start && entry.end === first.end,
    );
  function period(entry: Entry) {
    return (
      entry.start.replace('T', ' ').replaceAll('-', '.') +
      ' – ' +
      entry.end.replace('T', ' ').replaceAll('-', '.')
    );
  }
  const ranked = submitted
    .flatMap((p) =>
      p.entry.state === '채점 완료'
        ? [
            {
              ...p,
              ...developerResult(p.entry.reportIndex),
              reportIndex: p.entry.reportIndex,
            },
          ]
        : [],
    )
    .sort((a, b) => b.total - a.total);
  const [interview, select] = useState(() =>
    ranked.filter((p) => p.entry.interview).map((p) => p.id),
  );
  const filtered = submitted.filter(
    (p) =>
      (!filter || filter === p.entry.state) && p.name.includes(query.trim()),
  );
  const waiting = filtered.filter((p) => canRemind(p.entry, now));
  const ids = people.map((p) => p.id);
  const current = ranked.find((p) => p.id === report);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.showModal();
    return () => d.close();
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  function toggle(list: string[], id: string) {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  const names = new Set(submitted.map((p) => p.entry.examName ?? exam));
  const label =
    flow.mode === 'send'
      ? (plan?.title ?? exam)
      : (current?.entry.examName ??
        (names.size === 1 ? [...names][0] : opening.title));
  if (draft)
    return (
      <dialog
        ref={dialog}
        className={s.editor}
        aria-label="평가 만들기"
        onCancel={(e) => {
          e.preventDefault();
          build(undefined);
        }}
      >
        <button className={s.returnLink} onClick={() => build(undefined)}>
          ← 평가 링크 발송으로 돌아가기
        </button>
        <AssessmentBuilder
          key={draft.id}
          linkMode
          initial={draft}
          busy={false}
          online={false}
          canProctor={false}
          onSave={link}
        />
      </dialog>
    );
  return (
    <dialog
      ref={dialog}
      className={s.panel}
      onCancel={close}
      aria-label="AI 활용평가"
    >
      <header>
        <div>
          <small>{flow.mode === 'send' ? opening.title : label}</small>
          <h2>
            {current
              ? current.name + ' · 평가 리포트'
              : flow.mode === 'send'
                ? '평가 링크 발송'
                : results
                  ? '평가 결과 비교'
                  : '응시 현황'}
          </h2>
          {commonPeriod && !results && <small>{period(first)}</small>}
        </div>
        <button onClick={close} aria-label="닫기">
          <IconX size={20} />
        </button>
      </header>
      {flow.mode === 'send' && (
        <>
          <section className={s.setup}>
            <div className={s.examChoice}>
              <label>
                연결된 평가
                <select
                  aria-label="연결된 평가"
                  value={selected}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="original">{exam}</option>
                  {plans.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={create}>
                <IconPlus size={16} />
                평가 만들기
              </button>
            </div>
            {plan && (
              <details>
                <summary>
                  {plan.problems.length}문제 · {plan.timeLimitMinutes}분
                </summary>
                {plan.problems.map((item) => (
                  <p key={item.id}>{item.title}</p>
                ))}
              </details>
            )}
            <div className={s.dates}>
              <label>
                응시 시작
                <input
                  type="datetime-local"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label>
                응시 마감
                <input
                  type="datetime-local"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </div>
            {start && end && !canSendAt(start, end, now) && (
              <p role="alert">
                마감 시간을 현재와 응시 시작 시간 이후로 설정하세요.
              </p>
            )}
            <p>
              수신자　
              {people
                .slice(0, 3)
                .map((p) => p.name)
                .join(', ')}
              {ids.length > 3 ? ' 외 ' + (ids.length - 3) + '명' : ''}
            </p>
          </section>
          <footer>
            <small>시연용 · 실제 이메일은 발송되지 않습니다.</small>
            <button
              className={s.cta}
              disabled={!ids.length || !canSendAt(start, end, now)}
              onClick={() => {
                const time = Date.now();
                setNow(time);
                if (canSendAt(start, end, time))
                  send(start, end, label, selected);
              }}
            >
              {ids.length.toLocaleString('ko-KR')}명에게 평가 링크 일괄 발송
            </button>
          </footer>
        </>
      )}
      {flow.mode !== 'send' && !results && (
        <>
          <div className={s.summary} role="group" aria-label="응시 상태">
            {['', ...phases].map((state) => (
              <button
                key={state}
                aria-pressed={filter === state}
                onClick={() => {
                  setFilter(state);
                  notify('');
                }}
              >
                {state || '전체'}
                <b>
                  {submitted
                    .filter((p) => !state || p.entry.state === state)
                    .length.toLocaleString('ko-KR')}
                </b>
              </button>
            ))}
          </div>
          <div className={s.filters}>
            <input
              type="search"
              aria-label="응시자 검색"
              placeholder="이름 검색"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                notify('');
              }}
            />
            {(!filter || filter === '미응시') && waiting.length > 0 && (
              <button
                className={s.remind}
                onClick={() => {
                  const active = waiting
                    .filter((p) => canRemind(p.entry, Date.now()))
                    .map((p) => p.id);
                  if (active.length) {
                    remind(active);
                    notify(
                      '미응시자 ' +
                        active.length +
                        '명에게 리마인드 발송 완료 · 시연',
                    );
                  }
                }}
              >
                미응시자 리마인드 ({waiting.length}명)
              </button>
            )}
            {notice && <span role="status">{notice}</span>}
          </div>
          <section
            className={s.roster}
            data-common={!!commonPeriod}
            key={filter + ':' + query}
          >
            <div className={s.labels}>
              <span>지원자</span>
              {!commonPeriod && <span>응시 기간</span>}
              <span>상태</span>
            </div>
            <ScrollItems items={filtered} batch={50}>
              {(p, ref) => (
                <div className={s.person} key={p.id} ref={ref}>
                  <b>
                    {p.name}
                    {names.size > 1 && (
                      <small style={{ display: 'block' }}>
                        {p.entry.examName ?? exam}
                      </small>
                    )}
                  </b>
                  {!commonPeriod && <small>{period(p.entry)}</small>}
                  {p.entry.state === '채점 완료' ? (
                    <button
                      onClick={() => {
                        view(p.id);
                        showResults(true);
                      }}
                    >
                      {developerResult(p.entry.reportIndex).total}점{' '}
                      <IconChevronRight size={14} />
                    </button>
                  ) : (
                    <span>
                      {p.entry.state === '미응시'
                        ? now < new Date(p.entry.start).getTime()
                          ? '시작 전'
                          : now >= new Date(p.entry.end).getTime()
                            ? '미응시 · 마감'
                            : p.entry.reminded
                              ? '리마인드 발송'
                              : '미응시'
                        : p.entry.state}
                    </span>
                  )}
                </div>
              )}
            </ScrollItems>
            {!filtered.length && (
              <p className={s.empty}>조건에 맞는 지원자가 없습니다.</p>
            )}
          </section>
          <footer>
            <small>{filtered.length.toLocaleString('ko-KR')}명 표시</small>
            {ranked.length > 0 ? (
              <button className={s.cta} onClick={() => showResults(true)}>
                평가 결과 비교 ({ranked.length}명)
              </button>
            ) : (
              <button className={s.cta} onClick={close}>
                닫기
              </button>
            )}
          </footer>
        </>
      )}
      {flow.mode !== 'send' &&
        results &&
        (current ? (
          <>
            <p>
              {label}　·　총점 <b>{current.total}점</b>
            </p>
            <section>
              {skills.map((name, k) => (
                <div key={name} className={s.line}>
                  <span>{name}</span>
                  <meter min="0" max="100" value={current.scores[k]} />
                  <b>
                    {current.points[k]} / {weights[k]}점
                  </b>
                </div>
              ))}
              <DeveloperEvidence index={current.reportIndex} />
            </section>
            <footer>
              <button onClick={() => view('')}>결과 목록</button>
              <button
                className={s.cta}
                onClick={() => {
                  select(toggle(interview, current.id));
                  view('');
                }}
              >
                {interview.includes(current.id)
                  ? '면접 대상 해제'
                  : '면접 대상으로 선택'}
              </button>
            </footer>
          </>
        ) : (
          <>
            <div className={s.filters}>
              <button onClick={() => showResults(false)}>응시 현황</button>
              <small>
                {task.title} · {ranked.length}명 · 총점 순
              </small>
            </div>
            <section>
              <table>
                <thead>
                  <tr>
                    <th>면접</th>
                    <th>지원자</th>
                    <th>총점</th>
                    {skills.map((t) => (
                      <th key={t}>
                        {t}
                        <br />
                        <small>{weights[skills.indexOf(t)]}점</small>
                      </th>
                    ))}
                    <th>리포트</th>
                  </tr>
                </thead>
                <tbody>
                  <ScrollItems items={ranked} batch={50}>
                    {(p, endRef) => (
                      <tr key={p.id} ref={endRef}>
                        <td>
                          <input
                            aria-label={p.name + ' 면접 선택'}
                            type="checkbox"
                            checked={interview.includes(p.id)}
                            onChange={() => select(toggle(interview, p.id))}
                          />
                        </td>
                        <td>{p.name}</td>
                        <td>
                          <b>{p.total}</b>
                        </td>
                        {p.points.map((n, k) => (
                          <td key={skills[k]}>{n}</td>
                        ))}
                        <td>
                          <button onClick={() => view(p.id)}>
                            상세
                            <IconChevronRight size={14} />
                          </button>
                        </td>
                      </tr>
                    )}
                  </ScrollItems>
                </tbody>
              </table>
            </section>
            <footer>
              <span>{interview.length}명 선택</span>
              <button
                className={s.cta}
                disabled={!interview.length}
                onClick={() => {
                  confirmInterview(interview);
                  close();
                }}
              >
                면접 대상자 선정
              </button>
            </footer>
          </>
        ))}
    </dialog>
  );
}
