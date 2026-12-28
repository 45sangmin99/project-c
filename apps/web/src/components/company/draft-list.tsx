import { ButtonLink } from '../ui/button';
import { formatMonthDay } from './exam-dates';
import { FIELD_NAMES, type ExamDraft, type ExamValues } from './exam-draft';

interface DraftListProps {
  readonly drafts: readonly ExamDraft[];
}

export function DraftList({ drafts }: DraftListProps) {
  return (
    <section aria-labelledby="exam-drafts" className="mt-16">
      <h2 id="exam-drafts" className="title-studio border-b border-ink pb-3.5">
        임시 저장한 시험
      </h2>
      <ul>
        {drafts.map(({ id, values, savedOn, savedBy }) => {
          const name = values.name.trim() || '이름 없는 시험';
          return (
            <li
              key={id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 border-b border-line py-5"
            >
              <div className="min-w-0">
                <h3 className="title-sub">{name}</h3>
                <p className="text-cell mt-[3px]">
                  {describeEmptyFields(values)} {formatMonthDay(savedOn)}에{' '}
                  {savedBy} 님이 저장했습니다.
                </p>
              </div>
              <ButtonLink
                href={`/company/exams/${id}/edit`}
                aria-label={`${name} 이어서 만들기`}
              >
                이어서 만들기
              </ButtonLink>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function describeEmptyFields(values: ExamValues): string {
  const emptyNames = [
    ...(values.name.trim() === '' ? [FIELD_NAMES.name] : []),
    ...(values.problemId === null ? [FIELD_NAMES.problem] : []),
    ...(values.startsOn && values.endsOn ? [] : [FIELD_NAMES.period]),
    ...(values.applicantNames.length === 0 ? [FIELD_NAMES.applicants] : []),
  ];
  return emptyNames.length === 0
    ? '빠진 항목이 없습니다.'
    : `아직 정하지 않은 것은 ${emptyNames.join(', ')}입니다.`;
}
