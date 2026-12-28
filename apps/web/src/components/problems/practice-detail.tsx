'use client';

import {
  IconArrowRight,
  IconBrandGithub,
  IconDownload,
  IconExternalLink,
  IconFileText,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import {
  getArchiveUrl,
  getSourceLabel,
  isGitHubSource,
} from '@/lib/practice-source';
import type { PracticeManifest } from '@/lib/practice-catalog';
import type { AttemptState } from '../attempt/attempt-status';
import { practiceStates } from '../solver/practice-record';
import { ButtonLink } from '../ui/button';
import { Icon } from '../ui/icon';
import { BackLink } from '../ui/layout';
import { OriginalStatement } from './original-statement';
import { PracticeItem } from './practice-item';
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
  const archiveUrl = getArchiveUrl(practice.sourceUrl);
  const canResume = state === 'paused' || state === 'in-progress';
  const submitted = state === 'submitted';
  const completed = state === 'completed';
  const pendingAnswers = submitted && hasFollowUp;
  const heading = practice.statement?.match(/^# (.+)\r?\n/);
  const body = heading
    ? practice.statement?.slice(heading[0].length)
    : practice.statement;
  return (
    <main className="container pt-8 pb-16">
      <BackLink href="/problems">문제 목록</BackLink>
      <div className="mt-7 grid grid-cols-[minmax(0,1fr)_340px] items-start gap-x-18 gap-y-8 max-lg:grid-cols-1">
        <header>
          <p className="label-field text-blue-hover">
            {practice.client}
            {practice.review.basis === '참가 기록 복원' && ' · 참가 기록 복원'}
            {!practice.sourceUrl && ' · 자체 실습'}
          </p>
          <h1 className="sphinx-title mt-1 mb-3">
            {heading?.[1] ?? practice.title}
          </h1>
          {!practice.statement && (
            <p className="text-reading mt-6 border-t border-line pt-6 leading-[1.75] whitespace-pre-line text-ink">
              {practice.request}
            </p>
          )}
        </header>
        <aside className="rounded-panel border border-divider bg-(--paper) p-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2">
          {practice.timeLimitMinutes && (
            <p className="label-head mb-4">
              제한 시간 {practice.timeLimitMinutes}분
            </p>
          )}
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
            {practice.sourceUrl && (
              <ButtonLink
                href={practice.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Icon
                  icon={
                    isGitHubSource(practice.sourceUrl)
                      ? IconBrandGithub
                      : IconFileText
                  }
                  size={18}
                />
                {getSourceLabel(practice.sourceUrl)} 보기
                <Icon icon={IconExternalLink} size={15} />
              </ButtonLink>
            )}
            {archiveUrl && (
              <a
                href={archiveUrl}
                target="_blank"
                rel="noreferrer"
                className="text-cell mt-1 flex justify-center items-center gap-1.5 text-blue-hover hover:underline"
              >
                <Icon icon={IconDownload} size={15} />
                원본 저장소 ZIP 받기
              </a>
            )}
          </div>
        </aside>
        <article className="grid min-w-0 gap-8 lg:col-start-1">
          {body ? (
            <OriginalStatement text={body} />
          ) : (
            practice.sections.map((section) => (
              <section key={section.title}>
                <h2 className="title-section mb-3">{section.title}</h2>
                {section.intro && (
                  <p className="text-reading mb-3">{section.intro}</p>
                )}
                <ul className="text-reading grid list-disc gap-2.5 pl-5 leading-[1.75] marker:text-dim">
                  {section.items.map((line) => (
                    <li key={line}>
                      <PracticeItem text={line} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </article>
      </div>
    </main>
  );
}
