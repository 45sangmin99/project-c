'use client';

import { canPracticeInBrowser } from '@/lib/browser-practice';
import { IconArrowRight } from '@tabler/icons-react';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { ProctoredPracticeLink } from '../attempt/proctored-practice-link';
import { practiceStates } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { getSubmissionFields } from '../solver/submission-fields';
import { ExamResources } from './exam-resources';
import { ExamDetail } from './exam-detail';
import { VersionReviews } from './version-reviews';
import { practiceExams } from './practice-exams';

import { PracticeEntry } from '../solver/practice/practice-entry';

export interface PracticeDetailProps {
  readonly id: string;
  readonly practice: PracticeManifest;
  readonly workspace?: boolean;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor?: boolean;
}

export function PracticeDetail({
  id,
  practice,
  workspace,
  canProctor = false,
}: PracticeDetailProps) {
  const [state, setState] = useState<AttemptState | null>(null);
  const hasFollowUp = practice.questions.length > 0;
  useEffect(() => {
    if (workspace && !canPracticeInBrowser(practice.publication)) return;
    let active = true;
    void practiceStates([id]).then((states) => {
      if (active) setState(states[id] ?? 'not-started');
    });
    return () => {
      active = false;
    };
  }, [id, workspace, practice.publication]);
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
  const duration = practice.publication
    ? practice.publication.timeLimitMinutes + '분'
    : (exam?.duration ??
      (practice.timeLimitMinutes ? practice.timeLimitMinutes + '분' : null));
  const conditions = [
    ...(practice.publication && workspace
      ? [['공개 버전', practice.publication.number + '판']]
      : []),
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
          {practice.publication?.statement && (
            <details className="mt-7 border-t border-divider pt-5">
              <summary className="title-section cursor-pointer">
                {practice.publication.number}판 문제 지문
              </summary>
              <div className="text-reading mt-4 whitespace-pre-wrap wrap-anywhere">
                {practice.publication.statement}
              </div>
            </details>
          )}
          {practice.publication?.source === '회원 출제' && (
            <section className="mt-7 grid gap-3 text-reading wrap-anywhere">
              <h2 className="title-section">업무 요청</h2>
              <p className="whitespace-pre-line">{practice.request}</p>
              {practice.sections.map((section) => (
                <div key={section.title} className="whitespace-pre-line">
                  {section.items.join('\n')}
                </div>
              ))}
              {practice.publication.attachments.length > 0 && (
                <>
                  <h2 className="title-part mt-4">시작 파일</h2>
                  <ul className="grid gap-1 text-cell">
                    {practice.publication.attachments.map((file) => (
                      <li key={file.path}>
                        {file.path} ·{' '}
                        {Math.ceil(file.size / 1024).toLocaleString('ko-KR')} KB
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="text-cell text-muted">
                문제를 시작하면 작업 폴더에 지문과 자료가 열려요. 추가 조건은
                담당자에게 직접 물어보세요.
              </p>
            </section>
          )}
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
              <PracticeEntry
                browserPractice={canPracticeInBrowser(practice.publication)}
                problemId={id}
                versionId={practice.publication?.versionId}
                canProctor={canProctor}
              />
            ) : practice.publication?.source === '회원 출제' ? (
              <p role="status">지금은 개인 실습을 열 수 없습니다.</p>
            ) : (
              <>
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
                {canProctor && !pendingAnswers && (
                  <ProctoredPracticeLink problemId={id} />
                )}
              </>
            )}
            {(completed || submitted) && (
              <ButtonLink href={href + '/result'}>내 제출 기록</ButtonLink>
            )}
          </div>
        </aside>
        {workspace && practice.publication && (
          <VersionReviews problem={practice.publication} />
        )}
        <ExamDetail reviews={exam?.reviews ?? []} />
      </div>
    </main>
  );
}
