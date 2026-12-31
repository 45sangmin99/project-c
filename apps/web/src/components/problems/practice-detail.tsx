'use client';

import {
  IconBriefcase,
  IconBuilding,
  IconCalendarEvent,
  IconClipboardList,
  IconClock,
  IconInfoCircle,
} from '@tabler/icons-react';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { practiceStates } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink } from '../ui/layout';
import { getSubmissionFields } from '../solver/submission-fields';
import { ExamResources } from './exam-resources';
import { ExamDetail } from './exam-detail';
import { VersionReviews } from './version-reviews';
import { practiceExams } from './practice-exams';

import { PracticeEntry } from '../solver/practice/practice-entry';
import styles from './practice-detail.module.css';

export interface PracticeDetailProps {
  readonly example?: { score: number; maximum: number; href: string };
  readonly id: string;
  readonly practice: PracticeManifest;
  readonly workspace?: boolean;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor?: boolean;
}

export function PracticeDetail({
  example,
  id,
  practice,
  workspace,
  canProctor = false,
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
    id === 'toss-scheduling' && !workspace
      ? null
      : practice.publication
        ? practice.publication.timeLimitMinutes + '분'
        : (exam?.duration ??
          (practice.timeLimitMinutes
            ? practice.timeLimitMinutes + '분'
            : null));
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
    example
      ? ['평가 점수', example.score + ' / ' + example.maximum]
      : [
          '내 최고 점수',
          submitted || completed ? '채점 기록 없음' : '기록 없음',
        ],
  ];
  return (
    <main className={`personal-page ${styles.page}`}>
      <div className="container">
        <nav className={styles.back} aria-label="상위 페이지">
          <BackLink href="/problems">문제 목록</BackLink>
        </nav>
        <div className={styles.layout}>
          <header className={styles.intro}>
            <div className={styles.company}>
              {exam?.logo && (
                <Image
                  src={exam.logo}
                  alt=""
                  width={38}
                  height={38}
                  unoptimized
                />
              )}
              <strong>{practice.client}</strong>
              <span>{practice.review.basis}</span>
            </div>
            <h1>{practice.title}</h1>
            <p className={styles.request}>{practice.request}</p>
            <dl className={styles.meta}>
              <div>
                <dt>
                  <Icon icon={IconBriefcase} size={16} />
                  {id === 'musinsa' ? '과제 분야' : '직무'}
                </dt>
                <dd>{practice.job}</dd>
              </div>
              {exam && (
                <div>
                  <dt>
                    <Icon icon={IconCalendarEvent} size={16} />
                    {exam.dateLabel ?? '출제 시기'}
                  </dt>
                  <dd>{exam.date}</dd>
                </div>
              )}
            </dl>
          </header>
          <aside className={styles.entry} aria-labelledby="entry-title">
            <h2 id="entry-title">응시 정보</h2>
            <dl className={styles.conditions}>
              {conditions.map(([label, value]) => (
                <div
                  key={label}
                  className={label === '제한 시간' ? styles.time : undefined}
                >
                  <dt>
                    {label === '제한 시간' && (
                      <Icon icon={IconClock} size={17} />
                    )}
                    {label}
                  </dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className={styles.actions}>
              {example && (
                <ButtonLink href={example.href} prefetch={false}>
                  예시 풀이 결과 보기
                </ButtonLink>
              )}
              {workspace ? (
                <PracticeEntry
                  problemId={id}
                  versionId={practice.publication?.versionId}
                  canProctor={canProctor}
                />
              ) : id === 'toss-scheduling' ? (
                <ButtonLink href={href + '/solve'} variant="primary">
                  {state === 'paused'
                    ? '이어 풀기'
                    : completed
                      ? '다시 풀기'
                      : '문제 풀기'}
                </ButtonLink>
              ) : pendingAnswers ? (
                <ButtonLink href={href + '/questions'}>
                  제출 후 질문에 답하기
                </ButtonLink>
              ) : example ? null : (
                <p role="status" className={styles.notice}>
                  <Icon icon={IconInfoCircle} size={17} />
                  지금은 온라인 응시 환경을 열 수 없습니다.
                </p>
              )}
              {(completed || submitted) && (
                <ButtonLink href={href + '/result'}>내 제출 기록</ButtonLink>
              )}
            </div>
          </aside>
          <div className={styles.content}>
            <article className={styles.info}>
              {practice.publication?.statement && (
                <details className={styles.statement}>
                  <summary className="title-section cursor-pointer">
                    {practice.publication.number}판 문제 지문
                  </summary>
                  <div className="text-reading mt-4 whitespace-pre-wrap wrap-anywhere">
                    {practice.publication.statement}
                  </div>
                </details>
              )}
              {practice.publication?.source === '회원 출제' && (
                <section className="grid gap-3 text-reading wrap-anywhere">
                  <h2 className="title-section">업무 요청</h2>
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
                            {Math.ceil(file.size / 1024).toLocaleString(
                              'ko-KR',
                            )}{' '}
                            KB
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  <p className="text-cell text-muted">
                    문제를 시작하면 작업 폴더에 지문과 자료가 열려요. 추가
                    조건은 담당자에게 직접 물어보세요.
                  </p>
                </section>
              )}
              {[exam?.assignment, exam?.posting].map(
                (section) =>
                  section && (
                    <section key={section.title}>
                      <h2>
                        <Icon
                          icon={
                            section === exam?.posting
                              ? IconBuilding
                              : IconClipboardList
                          }
                          size={21}
                        />
                        {section.title}
                      </h2>
                      <dl className={styles.facts}>
                        {section.details.map(([label, value]) => (
                          <div key={label}>
                            <dt>{label}</dt>
                            <dd>{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ),
              )}
              {exam && practice.sourceUrl && (
                <ExamResources id={id} source={practice.sourceUrl} />
              )}
            </article>
            {workspace && practice.publication && (
              <VersionReviews problem={practice.publication} />
            )}
            <ExamDetail reviews={exam?.reviews ?? []} />
          </div>
        </div>
      </div>
    </main>
  );
}
