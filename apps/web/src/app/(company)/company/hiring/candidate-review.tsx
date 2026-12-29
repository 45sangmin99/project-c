import { useRef, useEffect, useState } from 'react';
import {
  IconChevronLeft,
  IconChevronRight,
  IconX,
  IconNotes,
  IconFileText,
  IconChartRadar,
} from '@tabler/icons-react';
import { designSections } from './design-application';
import { resumeSections, type Application } from './application';
import { skills, weights, developerResult } from './developer-results';
import { DeveloperEvidence } from './developer-evidence';
import s from './candidate-review.module.css';

function polygon(values: number[]) {
  return values
    .map((value, i) =>
      [
        105 + Math.sin((i * Math.PI) / 3) * value * 0.69,
        92 - Math.cos((i * Math.PI) / 3) * value * 0.69,
      ].join(','),
    )
    .join(' ');
}
function Report({ index }: { index: number }) {
  const result = developerResult(index);
  return (
    <>
      <div className={s.total}>
        AI 평가 <strong>{result.total}점</strong>
      </div>
      <svg
        viewBox="0 0 210 184"
        width="230"
        aria-hidden="true"
        className={s.chart}
      >
        {[25, 50, 75, 100].map((n) => (
          <polygon
            key={n}
            fill="none"
            stroke="var(--line)"
            points={polygon(skills.map(() => n))}
          />
        ))}
        <polygon
          points={polygon(result.scores)}
          fill="var(--blue)"
          fillOpacity=".15"
          stroke="var(--blue)"
          strokeWidth="1.6"
        />
        {skills.map((label, i) => (
          <text
            key={label}
            x={105 + Math.sin((i * Math.PI) / 3) * 90}
            y={96 - Math.cos((i * Math.PI) / 3) * 84}
            fontSize="10"
            fill="currentColor"
            textAnchor="middle"
          >
            {label}
          </text>
        ))}
      </svg>
      {skills.map((label, i) => (
        <div className={s.metric} key={label}>
          <span>{label}</span>
          <b style={{ marginLeft: 'auto' }}>{result.points[i]}</b>
          <small style={{ margin: '0 0 0 6px' }}>/ {weights[i]}점</small>
        </div>
      ))}
      <div className={s.question}>
        <b>면접 질문</b>
        <p>
          {result.evidence.tests[2] === false
            ? '같은 고객이 같은 금액으로 주문 B를 새로 만들었다면, A의 재시도와 어떻게 구분하시겠어요?'
            : result.evidence.tests[3]
              ? '결제 승인 직후 서버가 중단되면 재시도 요청을 어떻게 처리하시겠어요?'
              : '두 서버가 주문 A를 동시에 처리할 때 어느 시점에서 중복을 막을 수 있을까요?'}
        </p>
      </div>
    </>
  );
}

export function CandidateReview({
  name,
  id,
  stage,
  title,
  profile,
  index,
  count,
  navigate,
  close,
  action,
  actionLabel,
  reportIndex,
  note,
  saveNote,
}: {
  name: string;
  id: string;
  stage: string;
  title: string;
  profile: Application;
  index: number;
  count: number;
  navigate: (offset: number) => void;
  close: () => void;
  action?: () => void;
  actionLabel: string;
  reportIndex?: number;
  note: string;
  saveNote: (note: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(
    reportIndex === undefined ? '서류 평가' : 'AI 리포트',
  );
  const [highlight, select] = useState(-1);
  const rows = profile.portfolio
    ? designSections(profile)
    : resumeSections(profile);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={s.panel}
      ref={ref}
      aria-label={name + ' 지원자 상세'}
      onCancel={close}
    >
      <header className={s.header}>
        <div>
          <div className={s.name}>
            <h2>{name}</h2>
            <span>{stage}</span>
            <small>#{id.slice(7)}</small>
          </div>
          <p>
            {title} · {profile.role}
          </p>
        </div>
        <div className={s.nav}>
          <button
            aria-label="이전 지원자"
            disabled={index <= 0}
            onClick={() => navigate(-1)}
          >
            <IconChevronLeft size={18} />
          </button>
          <span>
            {(index + 1).toLocaleString('ko-KR')} /{' '}
            {count.toLocaleString('ko-KR')}
          </span>
          <button
            aria-label="다음 지원자"
            disabled={index >= count - 1}
            onClick={() => navigate(1)}
          >
            <IconChevronRight size={18} />
          </button>
          <button aria-label="닫기" onClick={close}>
            <IconX size={20} />
          </button>
        </div>
      </header>
      <div className={s.body}>
        <article className={s.paper}>
          {tab === 'AI 리포트' && reportIndex !== undefined ? (
            <DeveloperEvidence index={reportIndex} />
          ) : (
            <>
              <h3>지원서</h3>
              <dl className={s.facts}>
                <dt>희망 직무</dt>
                <dd>{profile.role} · 신입</dd>
                <dt>학력</dt>
                <dd>
                  {profile.school} {profile.major}{' '}
                  <small>{profile.graduation}</small>
                </dd>
              </dl>
              {rows.map((row, i) => (
                <section
                  key={row.title}
                  id={'response-' + i}
                  className={s.answer}
                  data-focus={highlight === i}
                >
                  <h4>{row.heading}</h4>
                  <div className={s.entry}>
                    <b>{row.label}</b>
                    {row.meta && <small>{row.meta}</small>}
                  </div>
                  {i === 1 && profile.portfolio && (
                    <div className={s.portfolio}>
                      {[profile.portfolio.before, profile.portfolio.after].map(
                        ([heading, first, second, button], index) => (
                          <figure key={index}>
                            <figcaption>
                              {index ? '개선 후' : '개선 전'}
                            </figcaption>
                            <div>
                              <b>{heading}</b>
                              <span>{first}</span>
                              <span>{second}</span>
                              <strong>{button}</strong>
                            </div>
                          </figure>
                        ),
                      )}
                    </div>
                  )}
                  <p>{row.body}</p>
                </section>
              ))}
            </>
          )}
        </article>
        <aside className={s.side}>
          <div className={s.tabs}>
            <button
              aria-pressed={tab === '서류 평가'}
              onClick={() => setTab('서류 평가')}
            >
              <IconFileText size={16} />
              서류 평가
            </button>
            {reportIndex !== undefined && (
              <button
                aria-pressed={tab === 'AI 리포트'}
                onClick={() => setTab('AI 리포트')}
              >
                <IconChartRadar size={16} />
                AI 리포트
              </button>
            )}
            <button
              aria-pressed={tab === '메모'}
              onClick={() => setTab('메모')}
            >
              <IconNotes size={16} />
              메모
            </button>
          </div>
          <div className={s.content}>
            {tab === '메모' ? (
              <>
                <label htmlFor="review-note">내 메모</label>
                <textarea
                  id="review-note"
                  value={note}
                  rows={9}
                  placeholder="면접에서 확인할 내용을 남겨두세요."
                  onChange={(e) => saveNote(e.target.value)}
                />
              </>
            ) : tab === 'AI 리포트' && reportIndex !== undefined ? (
              <Report index={reportIndex} />
            ) : (
              <>
                <div className={s.total}>
                  서류 점수
                  <strong>
                    {profile.total}
                    <small> / 100</small>
                  </strong>
                </div>
                {rows.map((row, i) => (
                  <button
                    className={s.reason}
                    key={row.title}
                    aria-pressed={highlight === i}
                    onClick={() => {
                      select(i);
                      ref.current
                        ?.querySelector('#response-' + i)
                        ?.scrollIntoView({ block: 'nearest' });
                    }}
                  >
                    <span>
                      <b>{row.title}</b>
                      <b>
                        {row.points}
                        <small> / 25</small>
                      </b>
                    </span>
                    <span className={s.track}>
                      <span style={{ width: row.points * 4 + '%' }} />
                    </span>
                    <p>{row.reason}</p>
                  </button>
                ))}
              </>
            )}
          </div>
        </aside>
      </div>
      <footer className={s.footer}>
        <small>공채 시연 데이터</small>
        {action && <button onClick={action}>{actionLabel}</button>}
      </footer>
    </dialog>
  );
}
