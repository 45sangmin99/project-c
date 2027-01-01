import type { Applicant, Finding } from './agent-tools';
import { mailRecipients } from './agent-mail';
import s from './hiring.module.css';

type Split = NonNullable<Finding['split']>;
export type SplitPreview = {
  jobId: string;
  interview: Applicant[];
  assessment: Applicant[];
  review: Applicant[];
  rest: Applicant[];
  split: Split;
  details: Finding['details'];
};

export function createSplitPreview(
  jobId: string,
  pool: Applicant[],
  split: Split,
  details: Finding['details'],
): SplitPreview | undefined {
  const current = new Map(
    pool
      .filter((p) => p.jobId === jobId && p.stage === '서류')
      .map((p) => [p.id, p]),
  );
  const groups = [
    split.interviewIds,
    split.assessmentIds,
    split.reviewIds,
    split.rejectionIds,
  ];
  const ids = groups.flat();
  if (
    !split.interviewIds.length ||
    !split.assessmentIds.length ||
    current.size !== ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !current.has(id))
  )
    return;
  const [interview, assessment, review, rest] = groups.map((group) =>
    group.flatMap((id) => current.get(id) ?? []),
  );
  return { jobId, interview, assessment, review, rest, split, details };
}

export function matchesSplit(plan: SplitPreview, pool: Applicant[]): boolean {
  const current = new Map(
    pool
      .filter((p) => p.jobId === plan.jobId && p.stage === '서류')
      .map((p) => [p.id, p.revision]),
  );
  const people = [
    ...plan.interview,
    ...plan.assessment,
    ...plan.review,
    ...plan.rest,
  ];
  return (
    current.size === people.length &&
    people.every((p) => current.get(p.id) === p.revision)
  );
}

function RecipientGroup({
  title,
  people,
  mail,
}: {
  title: string;
  people: Applicant[];
  mail: boolean;
}) {
  const count = mail ? mailRecipients(people).addresses.length : 0;
  return (
    <details>
      <summary style={{ cursor: 'pointer' }}>
        {title} <strong>{people.length.toLocaleString('ko-KR')}명</strong>
        {mail && (count ? ' · 수신 주소 ' + count + '개' : ' · 모의 발송')}
      </summary>
      <div style={{ maxHeight: 150, overflowY: 'auto' }}>
        {people.map((p) => (
          <p key={p.id}>
            {p.name} · {p.position} · 서류 {p.screeningScore ?? '미채점'}
            {p.screeningScore != null && '점'}
          </p>
        ))}
      </div>
    </details>
  );
}

export function ScreeningSplit({
  plan,
  close,
  confirm,
  disabled,
}: {
  plan: SplitPreview;
  close: () => void;
  confirm: () => void;
  disabled: boolean;
}) {
  const { interview, assessment, review, rest, split, details } = plan;
  return (
    <div className={s.basicReview}>
      <RecipientGroup
        title={split.interviewMail ? '면접 이동 및 안내 메일' : '면접 이동'}
        people={interview}
        mail={split.interviewMail}
      />
      <RecipientGroup title="AI 평가 이동" people={assessment} mail={false} />
      {review.length > 0 && (
        <>
          <strong>추가 검토 {review.length}명 · 서류 유지</strong>
          {review.map((p) => (
            <section key={p.id}>
              <b>{p.name}</b> · {p.position}
              <p style={{ whiteSpace: 'pre-line' }}>
                {details.find((d) => d.id === p.id)?.evidence}
              </p>
            </section>
          ))}
        </>
      )}
      {rest.length > 0 && (
        <RecipientGroup
          title={
            split.rejectionMail ? '탈락 메일 대상 · 서류 유지' : '서류 유지'
          }
          people={rest}
          mail={split.rejectionMail}
        />
      )}
      {(split.interviewMail || split.rejectionMail) && (
        <p>이동이 완료되면 메일 초안이 열립니다. 자동으로 발송되지 않습니다.</p>
      )}
      <div className={s.row}>
        <button type="button" className={s.btn} onClick={close}>
          취소
        </button>
        <button
          type="button"
          className={s.primary}
          disabled={disabled}
          onClick={confirm}
        >
          {interview.length + assessment.length}명 이동
        </button>
      </div>
    </div>
  );
}
