import {
  IconChevronLeft,
  IconChevronRight,
  IconEyeOff,
} from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button, ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink, MetaLine } from '../ui/layout';
import type { GradingSubmission } from './grading';

interface GradingHeaderProps {
  readonly submission: GradingSubmission;
  readonly graderLabel: string;
  readonly submittedCount: number;
  readonly totalCount: number;
  readonly previousId: string | undefined;
  readonly nextId: string | undefined;
}

export function GradingHeader({
  submission,
  graderLabel,
  submittedCount,
  totalCount,
  previousId,
  nextId,
}: GradingHeaderProps) {
  const { id, problem, rubricVersion } = submission;
  return (
    <div className="container pt-[26px] pb-5">
      <BackLink href="/operator/grading">채점할 제출물</BackLink>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3.5">
        <div className="min-w-0">
          <h1 className="title-page">제출물 {id}</h1>
          <div className="mt-[5px]">
            <MetaLine>
              <Link
                href={`/problems/${problem.id}`}
                className="text-blue-hover underline underline-offset-3"
              >
                {problem.title}
              </Link>
              <span>{graderLabel}</span>
              <span>채점 기준 버전 {rubricVersion}</span>
              <span>
                제출물 {totalCount}개 중 {submittedCount}개 제출함
              </span>
            </MetaLine>
          </div>
          <BlindNotice />
        </div>
        <div className="flex gap-2">
          <SubmissionLink id={previousId}>
            <Icon icon={IconChevronLeft} size={16} />
            이전 제출물
          </SubmissionLink>
          <SubmissionLink id={nextId}>
            다음 제출물
            <Icon icon={IconChevronRight} size={16} />
          </SubmissionLink>
        </div>
      </div>
    </div>
  );
}

export function BlindNotice() {
  return (
    <p className="text-cell mt-[9px] flex items-start gap-[7px] text-note-ink">
      <Icon icon={IconEyeOff} size={17} className="mt-0.5" />세 명이 따로
      채점합니다. 다른 채점자와 AI의 점수는 세 명이 모두 제출한 뒤에 볼 수
      있습니다.
    </p>
  );
}

interface SubmissionLinkProps {
  /** 더 갈 제출물이 없으면 undefined다. */
  readonly id: string | undefined;
  readonly children: ReactNode;
}

function SubmissionLink({ id, children }: SubmissionLinkProps) {
  return id === undefined ? (
    <Button disabled>{children}</Button>
  ) : (
    <ButtonLink href={`/operator/grading/${id}`}>{children}</ButtonLink>
  );
}
