import { TriangleRadar } from '@/components/report/result-radar';
import { hiringAxes } from '@/components/report/triangle-scores';
import { grade, rubric } from './screening-rubric';
import { ReviewTabs } from './review-tabs';
import { useRef, useEffect, useState } from 'react';
import {
  IconChevronLeft,
  IconChevronRight,
  IconX,
  IconNotes,
  IconFileText,
} from '@tabler/icons-react';
import type { HiringReport } from '@project-c/contracts';
import { z } from 'zod';
const text = z.string();
const profileSchema = z.object({
  role: text,
  school: text,
  major: text,
  graduation: text,
  portfolio: z
    .object({ before: z.array(text), after: z.array(text) })
    .optional(),
  rows: z.array(
    z.object({
      heading: text,
      title: text,
      label: text,
      meta: text,
      body: text,
      reason: text,
      points: z.number(),
    }),
  ),
});
import { DeveloperEvidence } from './developer-evidence';
import s from './candidate-review.module.css';

function Report({
  report: result,
  interview,
}: {
  report: HiringReport;
  interview: boolean;
}) {
  const { skills, weights } = result;
  return (
    <>
      <div className={s.total}>
        AI 평가 <strong>{result.total}점</strong>
      </div>
      {'reviewNotes' in result && (
        <details className={s.rubric}>
          <summary>점수 산정 방식</summary>
          <p>
            이 평가에서는 각 항목의 기준 4개에 배점을 똑같이 나눕니다. 결과물은
            테스트 통과 건수로 계산하고, 총점만 반올림합니다.
          </p>
        </details>
      )}
      <div className={s.chart}>
        <TriangleRadar scores={hiringAxes(result)} />
      </div>
      {skills.map((label, i) => (
        <div className={s.metric} key={label}>
          <span>{label}</span>
          <b style={{ marginLeft: 'auto' }}>{result.points[i]}</b>
          <small style={{ margin: '0 0 0 6px' }}>/ {weights[i]}점</small>
        </div>
      ))}
      {interview && (
        <div className={s.question}>
          <b>면접 질문</b>
          <p>{result.question}</p>
        </div>
      )}
    </>
  );
}

export function CandidateReview({
  initialApplication,
  name,
  stage,
  assessmentStatus,
  title,
  url,
  score,
  previewRubric,
  index,
  count,
  navigate,
  close,
  action,
  actionLabel,
  report,
  note,
  saveNote,
}: {
  initialApplication?: boolean;
  name: string;
  stage: string;
  assessmentStatus?: string;
  title: string;
  url: string;
  score?: number | null;
  previewRubric?: boolean;
  index: number;
  count: number;
  navigate: (offset: number) => void;
  close: () => void;
  action?: () => void;
  actionLabel: string;
  report?: HiringReport;
  note: string;
  saveNote: (note: string) => Promise<boolean>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ai, setAI] = useState(!initialApplication && stage === 'AI 평가');
  const [memo, setMemo] = useState(false);
  const [highlight, select] = useState(-1);

  const [draft, edit] = useState(note);
  const [profile, load] = useState<z.infer<typeof profileSchema>>();
  const [failure, fail] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    fetch(url, { signal: abort.signal, cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const value = profileSchema.parse((await r.json()).profile);
        if (!abort.signal.aborted) load(value);
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(true);
      });
    return () => abort.abort();
  }, [url]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);
  const original = profile?.rows ?? [];
  const levels = original.map((row) =>
    [10, 14, 18, 23, 25].indexOf(row.points),
  );
  const result =
    previewRubric &&
    original.length === rubric.length &&
    original.every((r, i) => r.title === rubric[i].title && levels[i] >= 0)
      ? grade(levels, original[1].body)
      : undefined;
  const graded = result && result.total === score ? result : undefined;
  const rows = original.map((row, i) => ({
    ...row,
    points: graded?.points[i] ?? row.points,
    max: graded ? rubric[i].points.at(-1)! : 25,
  }));
  const loading = (
    <p role="status">
      {failure
        ? '지원서를 불러오지 못했습니다.'
        : '지원서를 불러오는 중입니다.'}
    </p>
  );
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
            <small>{profile?.role}</small>
          </div>
          <p>
            {title}

            {assessmentStatus && ' · ' + assessmentStatus}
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
          <ReviewTabs
            stage={stage}
            hasResult={!!report}
            ai={ai}
            select={setAI}
          />
          {ai ? (
            report ? (
              <DeveloperEvidence report={report} />
            ) : (
              <p role="status">{assessmentStatus ?? '결과 대기 중'}</p>
            )
          ) : !profile ? (
            loading
          ) : (
            <>
              <h3>{name}</h3>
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
                  <h4>
                    {row.heading}{' '}
                    {graded && (
                      <small className={s.rowScore}>
                        {row.points} / {row.max}점
                      </small>
                    )}
                  </h4>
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
            <button aria-pressed={!memo} onClick={() => setMemo(false)}>
              <IconFileText size={16} />
              {ai ? '평가 결과' : '서류 평가'}
            </button>
            <button aria-pressed={memo} onClick={() => setMemo(true)}>
              <IconNotes size={16} />
              메모
            </button>
          </div>
          <div className={s.content}>
            {memo ? (
              <>
                <label htmlFor="review-note">내 메모</label>
                <textarea
                  id="review-note"
                  value={draft}
                  maxLength={12000}
                  rows={9}
                  placeholder="면접에서 확인할 내용을 남겨두세요."
                  onChange={(e) => edit(e.target.value)}
                />
                <button
                  disabled={draft === note}
                  onClick={async () => {
                    if (await saveNote(draft)) setMemo(false);
                  }}
                >
                  메모 저장
                </button>
              </>
            ) : ai ? (
              report ? (
                <Report report={report} interview={stage === '면접'} />
              ) : (
                <p>아직 평가 결과가 없습니다.</p>
              )
            ) : !profile ? (
              loading
            ) : (
              <>
                <div className={s.total}>
                  서류 점수
                  <strong>
                    {score}
                    <small> / 100</small>
                  </strong>
                </div>
                {graded && (
                  <details className={s.rubric}>
                    <summary>항목별 배점과 채점 기준</summary>
                    <p>
                      직접 구현한 기능과 결과에 40점, 기술 적용에 25점을 둡니다.
                      경력은 기간과 무관하게 담당 업무로 평가합니다. 각 항목에서
                      확인한 가장 높은 한 단계만 합산합니다.
                    </p>
                    {rubric.map((item, i) => (
                      <section key={item.title}>
                        <h4>
                          {item.title} · {rows[i].max}점
                        </h4>
                        {item.labels.map((label, n) => (
                          <div
                            key={label}
                            data-current={item.points[n] === rows[i].points}
                          >
                            <strong>{item.points[n]}점</strong>
                            {label}
                          </div>
                        ))}
                      </section>
                    ))}
                  </details>
                )}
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
                        <small> / {row.max}</small>
                      </b>
                    </span>
                    <span className={s.track}>
                      <span
                        style={{ width: (row.points / row.max) * 100 + '%' }}
                      />
                    </span>
                    <p>
                      {graded
                        ? i === 3
                          ? row.body.split('. ').at(-1)
                          : row.body
                        : row.reason}
                    </p>
                    {graded && (
                      <span className={s.anchor}>
                        {rubric[i].labels[rubric[i].points.indexOf(row.points)]}
                      </span>
                    )}
                  </button>
                ))}
              </>
            )}
          </div>
        </aside>
      </div>
      <footer className={s.footer}>
        {action && <button onClick={action}>{actionLabel}</button>}
      </footer>
    </dialog>
  );
}
