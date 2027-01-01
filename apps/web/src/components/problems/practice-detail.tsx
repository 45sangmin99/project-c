'use client';

import {
  IconBriefcase,
  IconBuilding,
  IconCalendarEvent,
  IconClipboardList,
  IconClock,
} from '@tabler/icons-react';
import { practiceMaterial } from '@project-c/contracts';
import Image from 'next/image';
import { useEffect, useState } from 'react';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { practiceStates } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink } from '../ui/layout';
import { getSubmissionFields } from '../solver/submission-fields';
import { assessmentLabels } from '../solver/assessment/assessment-sheet';
import { ExamResources } from './exam-resources';
import { ExamDetail } from './exam-detail';
import { VersionReviews } from './version-reviews';
import { getPracticeGuide, practiceExams } from './practice-exams';

import {
  PracticeEntry,
  PracticeButtons,
} from '../solver/practice/practice-entry';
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
  isMember,
  example,
  id,
  practice,
  workspace,
  canProctor = false,
}: PracticeDetailProps & { readonly isMember: boolean }) {
  const [state, setState] = useState<AttemptState | null>(null);
  const assessment = practice.publication?.assessmentType;
  const hasFollowUp = practice.questions.length > 0;
  useEffect(() => {
    if (!isMember || workspace || assessment) return;
    let active = true;
    void practiceStates([id]).then((states) => {
      if (active) setState(states[id] ?? 'not-started');
    });
    return () => {
      active = false;
    };
  }, [isMember, id, workspace, assessment]);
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
  const duration = practice.publication
    ? practice.publication.timeLimitMinutes + '분'
    : (exam?.duration ??
      (practice.timeLimitMinutes ? practice.timeLimitMinutes + '분' : null));
  const conditions = [
    ...(assessment ? [['평가 유형', assessmentLabels[assessment]]] : []),
    ...(practice.publication && workspace
      ? [['공개 버전', practice.publication.number + '판']]
      : []),
    ...(duration
      ? [
          [
            practice.publication &&
            practiceMaterial(id, practice.publication.number)
              ? '연습 시간'
              : '제한 시간',
            duration,
          ],
        ]
      : []),
    ...(exam?.deadline ? [['제출 마감', exam.deadline]] : []),
    ...(!duration && !exam?.deadline
      ? [['제한 시간', '공개 지문에 미기재']]
      : []),
    ...(exam ? [['사용 가능 도구', exam.tools]] : []),
    [
      exam ? '전형 제출 방식' : '제출 형식',
      assessment
        ? {
            knowledge: '객관식',
            application: '객관식 · 주관식',
            professional: '실무형 답안',
          }[assessment]
        : (exam?.submission ?? Array.from(formats).join(' · ')),
    ],
    example
      ? ['평가 점수', example.score + ' / ' + example.maximum]
      : [
          '내 최고 점수',
          submitted || completed ? '채점 기록 없음' : '기록 없음',
        ],
  ];
  return (
    <article>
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
              {!isMember ? (
                <PracticeEntry
                  visitor
                  workspace={workspace}
                  problemId={id}
                  versionId={practice.publication?.versionId}
                  canProctor={false}
                  guide={getPracticeGuide(id, practice)}
                />
              ) : assessment ? (
                <ButtonLink
                  href={href + '/exam'}
                  prefetch={false}
                  variant="primary"
                  size="large"
                >
                  시험 응시하기
                </ButtonLink>
              ) : (
                <>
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
                      guide={getPracticeGuide(id, practice)}
                    />
                  ) : (
                    <>
                      {pendingAnswers && (
                        <ButtonLink href={href + '/questions'}>
                          제출 후 질문에 답하기
                        </ButtonLink>
                      )}
                      <PracticeButtons problemId={id} />
                    </>
                  )}
                  {(completed || submitted) && (
                    <ButtonLink href={href + '/result'}>
                      내 제출 기록
                    </ButtonLink>
                  )}
                </>
              )}
            </div>
          </aside>
          <div className={styles.content}>
            <article className={styles.info}>
              {assessment && (
                <section className="grid gap-2 text-reading">
                  <h2 className="title-section">시험 안내</h2>
                  <p>
                    응시하면 바로 풀이 시간이 시작돼요. 답안은 자동 저장되고,
                    시간이 끝나면 마지막으로 저장된 답안이 제출돼요.
                  </p>
                  {assessment !== 'knowledge' && (
                    <p>
                      제공 자료 옆의 ‘채팅에 추가’를 눌러 RAON과 함께 자료를
                      살펴볼 수 있어요.
                    </p>
                  )}
                </section>
              )}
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
            {isMember && workspace && practice.publication && (
              <VersionReviews problem={practice.publication} />
            )}
            <ExamDetail reviews={exam?.reviews ?? []} />
          </div>
        </div>
      </div>
    </article>
  );
}
