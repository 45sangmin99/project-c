import { ReviewTabs } from './review-tabs';
import { useEffect, useState } from 'react';
import { DeveloperEvidence } from './developer-evidence';
import { reviewResult } from './review-result';
import Link from 'next/link';
import type { HiringData } from '@project-c/contracts';
import { type CandidateScore } from '@/components/company/assessment/candidates';
import type { HiringReport } from '@project-c/contracts';
import s from './candidate-review.module.css';

type Person = HiringData['people'][number];
type Invite = HiringData['invites'][number];

export function RecordPaper({
  initialApplication,
  org,
  person,
  invite,
  examName,
  assessmentStatus,
  report,
}: {
  initialApplication?: boolean;
  org: string;
  person: Person;
  invite?: Invite;
  examName?: string;
  assessmentStatus?: string;
  report?: HiringReport;
}) {
  const [text, setText] = useState<string | null>();
  const [error, fail] = useState(false);
  const [ai, setAI] = useState(!initialApplication && person.stage === 'AI 평가');
  const [score, setScore] = useState<CandidateScore | null>();
  const [resultError, setResultError] = useState(false);
  const completed = invite?.state === 'completed';
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    fetch(
      '/api/company/recruiting/' +
        org +
        '/jobs/' +
        person.jobId +
        '/applicants/' +
        person.id,
      { signal, cache: 'no-store' },
    )
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data: unknown = await r.json();
        if (
          !data ||
          typeof data !== 'object' ||
          !('applicationText' in data) ||
          (data.applicationText !== null &&
            typeof data.applicationText !== 'string')
        )
          throw new Error();
        if (!signal.aborted) setText(data.applicationText || null);
      })
      .catch(() => {
        if (!signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [org, person.id, person.jobId]);
  useEffect(() => {
    if (!completed || !invite) return;
    let active = true;
    reviewResult(invite.examId, invite.id)
      .then((result) => {
        if (active) setScore(result);
      })
      .catch(() => {
        if (active) setResultError(true);
      });
    return () => {
      active = false;
    };
  }, [completed, invite?.examId, invite?.id]);

  return (
    <article className={s.paper}>
      <ReviewTabs
        stage={person.stage}
        hasResult={completed || !!report}
        ai={ai}
        select={setAI}
      />
      {ai && report !== undefined && (!invite || !score) ? (
        <DeveloperEvidence report={report} />
      ) : ai && completed && invite && score ? (
        <>
          <h3>{examName ?? 'AI 평가'}</h3>
          <div className={s.total}>
            종합 점수
            <strong>
              {score.total.percent === null
                ? '검토 중'
                : Math.round(score.total.percent) + '점'}
            </strong>
          </div>
          {score.items.map(({ criterion, result }) => (
            <section key={criterion.id} className={s.answer}>
              <h4>{criterion.name}</h4>
              <p>{result.reasoning}</p>
            </section>
          ))}
          {score.explanations &&
            Object.entries(score.explanations).map(([skill, reason]) => (
              <section key={skill} className={s.answer}>
                <h4>{skill}</h4>
                <p>{reason}</p>
              </section>
            ))}
          <Link
            href={
              '/company/exams/' + invite.examId + '/applicants/' + invite.id
            }
          >
            평가 결과 상세 보기
          </Link>
        </>
      ) : ai ? (
        resultError ? (
          <p role="alert">AI 평가 결과를 불러오지 못했습니다.</p>
        ) : (
          <p role="status">
            {completed
              ? score === undefined
                ? '평가 결과를 불러오는 중입니다.'
                : '채점 대기 중'
              : assessmentStatus || '초대 전'}
          </p>
        )
      ) : (
        <>
          <h3>{person.name}</h3>
          <dl className={s.facts}>
            {person.position && (
              <>
                <dt>지원 직무</dt>
                <dd>{person.position}</dd>
              </>
            )}
            {person.email && (
              <>
                <dt>이메일</dt>
                <dd>{person.email}</dd>
              </>
            )}
          </dl>
          {error ? (
            <p role="alert">지원서를 불러오지 못했습니다.</p>
          ) : text === undefined ? (
            <p role="status">지원서를 불러오는 중입니다.</p>
          ) : text ? (
            <section className={s.answer}>
              <h4>지원서 내용</h4>
              <p style={{ whiteSpace: 'pre-wrap' }}>{text}</p>
            </section>
          ) : (
            <p>등록된 지원서 본문이 없습니다.</p>
          )}
        </>
      )}
    </article>
  );
}
