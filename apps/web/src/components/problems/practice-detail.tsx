'use client';

import { IconArrowRight } from '@tabler/icons-react';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { practiceStates } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { getSubmissionFields } from '../solver/submission-fields';
import { ExamResources } from './exam-resources';
import { ExamDetail } from './exam-detail';
import { practiceExams } from './practice-exams';

import { PracticeEntry } from '../solver/practice/practice-entry';

export interface PracticeDetailProps {
  readonly id: string;
  readonly practice: PracticeManifest;
  readonly workspace?: boolean;
}

export function PracticeDetail({
  id,
  practice,
  workspace,
}: PracticeDetailProps) {
  const [state, setState] = useState<AttemptState | null>(null);
  const hasFollowUp = practice.questions.length > 0;
  useEffect(() => {
    if (workspace) return;
    let active = true;
    void practiceStates([id]).then((states) => {
      if (active) setState(states[id] ?? 'not-started');
    });
    return () => {
      active = false;
    };
  }, [id, workspace]);
  const href = '/problems/' + id;
  const exam = practiceExams.get(id);
  const canResume = state === 'paused' || state === 'in-progress';
  const submitted = state === 'submitted';
  const completed = state === 'completed';
  const pendingAnswers = submitted && hasFollowUp;
  const fields = getSubmissionFields(practice);
  const formats = new Set<string>(
    fields.map(({ kind }) =>
      kind === 'url' ? '링크' : kind === 'choice' ? '선택형' : '답변',
    ),
  );
  if (
    practice.acceptFiles ||
    practice.deliverables?.length ||
    practice.implementation ||
    !fields.some((field) => !field.optional)
  )
    formats.add(practice.acceptFiles ? '첨부 파일' : '작업 공간 파일');
  const duration =
    exam?.duration ??
    (practice.timeLimitMinutes ? practice.timeLimitMinutes + '분' : null);
  const conditions = [
    ...(duration ? [['제한 시간', duration]] : []),
    ...(exam?.deadline ? [['제출 마감', exam.deadline]] : []),
    ...(!duration && !exam?.deadline
      ? [['제한 시간', '공개 지문에 미기재']]
      : []),
    ...(exam ? [['사용 가능 도구', exam.tools]] : []),
    [
      exam ? '전형 제출 방식' : '제출 형식',
      exam?.submission ?? Array.from(formats).join(' · '),
    ],
    ['내 최고 점수', submitted || completed ? '채점 기록 없음' : '기록 없음'],
  ];
  return (
    <main className="container pt-8 pb-16">
      <div className="grid grid-cols-[minmax(0,1fr)_340px] grid-rows-[auto_1fr] items-start gap-x-18 gap-y-8 max-lg:grid-cols-1 max-lg:grid-rows-none">
        <header className="min-w-0 break-keep">
          <div className="flex items-center gap-3">
            {exam?.logo && (
              <Image
                src={exam.logo}
                alt=""
                width={52}
                height={52}
                unoptimized
                className="rounded-lg"
              />
            )}
            <p className="label-field text-ink">{practice.client}</p>
          </div>
          <h1 className="sphinx-title mt-2 mb-5 wrap-anywhere">
            {practice.title}
          </h1>
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-cell">
            {[
              [id === 'musinsa' ? '과제 분야' : '직무', practice.job],
              ...(exam ? [[exam.dateLabel ?? '출제 시기', exam.date]] : []),
            ].map(([label, value]) => (
              <div key={label} className="flex gap-3">
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          {[exam?.posting, exam?.assignment].map(
            (section) =>
              section && (
                <section
                  key={section.title}
                  className="mt-8 border-t border-divider pt-6"
                >
                  <h2 className="title-section">{section.title}</h2>
                  <dl className="mt-5 grid gap-3 text-cell leading-relaxed">
                    {section.details.map(([label, value]) => (
                      <div
                        key={label}
                        className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 max-sm:grid-cols-[4rem_1fr]"
                      >
                        <dt className="text-muted">{label}</dt>
                        <dd className="text-ink wrap-anywhere">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ),
          )}
          {exam && practice.sourceUrl && (
            <ExamResources id={id} source={practice.sourceUrl} />
          )}
        </header>
        <aside className="rounded-panel border border-divider bg-(--paper) p-6 lg:sticky lg:top-[calc(var(--header)+1px+1.5rem)] lg:col-start-2 lg:row-span-2">
          <dl className="mb-5 grid gap-4 text-cell">
            {conditions.map(([label, value]) => (
              <div
                key={label}
                className="flex justify-between gap-4 last:border-t last:border-line last:pt-4"
              >
                <dt className="shrink-0 text-muted">{label}</dt>
                <dd className="text-right font-semibold break-keep wrap-anywhere text-ink">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="grid gap-2">
            {workspace ? (
              <PracticeEntry problemId={id} />
            ) : (
              <ButtonLink
                href={pendingAnswers ? href + '/questions' : href + '/solve'}
                prefetch={false}
                variant="primary"
                size="large"
              >
                {pendingAnswers
                  ? '제출 후 질문에 답하기'
                  : canResume
                    ? '이어 풀기'
                    : completed || submitted
                      ? '다시 풀기'
                      : '풀이 시작하기'}
                <Icon icon={IconArrowRight} size={17} />
              </ButtonLink>
            )}
            {(completed || submitted) && (
              <ButtonLink href={href + '/result'}>내 제출 기록</ButtonLink>
            )}
          </div>
        </aside>
        <ExamDetail reviews={exam?.reviews ?? []} />
      </div>
    </main>
  );
}
