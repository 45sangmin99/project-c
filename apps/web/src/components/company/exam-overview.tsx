'use client';

import { IconLock, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { EmptyState } from '../ui/layout';
import { Toast, type ToastMessage } from '../ui/toast';
import { ClosedExams } from './closed-exams';
import { DraftList } from './draft-list';
import type { CompanyExam, ExamApplicant } from './exam';
import type { ExamDraft } from './exam-draft';
import { clearNotice, useExamSession } from './exam-session';
import { OpenExam } from './open-exam';

interface ExamOverviewProps {
  readonly companyName: string;
  readonly exams: readonly CompanyExam[];
  readonly drafts: readonly ExamDraft[];
  /** YYYY-MM-DD */
  readonly today: string;
  /** 이 서버에서 감독 기능을 쓸 수 있는지 */
  readonly canProctor: boolean;
}

export function ExamOverview({
  companyName,
  exams,
  drafts,
  today,
  canProctor,
}: ExamOverviewProps) {
  const session = useExamSession();
  const [copyToast, setCopyToast] = useState<ToastMessage | null>(null);
  const toast: ToastMessage | null = session.notice
    ? { text: session.notice, tone: 'success' }
    : copyToast;

  const allExams = [...session.createdExams, ...exams];
  const openExams = allExams.filter(({ state }) => state === 'open');
  const closedExams = allExams.filter(({ state }) => state === 'closed');
  const changedIds = [...session.drafts, ...session.createdExams].map(
    ({ id }) => id,
  );
  const allDrafts = [
    ...session.drafts,
    ...drafts.filter(({ id }) => !changedIds.includes(id)),
  ];
  const isEmpty =
    openExams.length + closedExams.length + allDrafts.length === 0;

  async function copyLink({ inviteToken, name }: ExamApplicant): Promise<void> {
    if (inviteToken === null) {
      setCopyToast({
        text: '이 화면에서 만든 시험은 아직 저장되지 않아 링크가 없어요.',
        tone: 'info',
      });
      return;
    }
    const link = `${location.origin}/invite/${inviteToken}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopyToast({
        text: `${name}의 응시 링크를 복사했어요.`,
        tone: 'success',
      });
    } catch {
      setCopyToast({
        text: '링크를 복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.',
        tone: 'info',
      });
    }
  }

  function hideToast(): void {
    setCopyToast(null);
    clearNotice();
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3.5 border-b border-line pb-5">
        <div>
          <h1 className="title-studio">시험</h1>
          <p className="text-cell mt-[3px] flex items-start gap-1.5">
            <Icon icon={IconLock} size={16} className="mt-0.5 text-muted" />
            {companyName} 구성원만 시험과 결과를 볼 수 있습니다.
          </p>
        </div>
        <ButtonLink
          href="/company/exams/new?mode=company"
          variant="primary"
          size="large"
        >
          <Icon icon={IconPlus} size={17} />
          시험 만들기
        </ButtonLink>
      </div>
      {isEmpty && (
        <EmptyState
          title="아직 만든 시험이 없어요"
          description="문제와 응시 기간을 고르면 지원자마다 응시 링크를 발급합니다."
        />
      )}
      {openExams.map((exam) => (
        <OpenExam
          key={exam.id}
          exam={exam}
          today={today}
          // 방금 만든 시험은 이 브라우저에만 있어 현황 화면을 열 수 없다.
          canMonitor={canProctor && exam.isProctored && exams.includes(exam)}
          onCopyLink={copyLink}
        />
      ))}
      {allDrafts.length > 0 && <DraftList drafts={allDrafts} />}
      <ClosedExams exams={closedExams} today={today} />
      <Toast message={toast} onHide={hideToast} />
    </>
  );
}
