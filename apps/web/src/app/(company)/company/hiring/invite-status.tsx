'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useState } from 'react';
import { createApplicantHref } from '@/components/company/applicant-result';
import {
  CopyInvitation,
  createInviteUrl,
} from '@/components/company/copy-invitation';
import type { CompanyExam } from '@/components/company/exam';
import { createRecordHref } from '@/components/proctoring/recording-anchor';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import {
  getInviteState,
  INVITE_STATES,
  type InviteState,
} from './invite-state';

/** 열어 둔 동안 이 간격으로 서버에서 다시 읽는다. */
const REFRESH_MS = 15_000;

interface InviteStatusProps {
  readonly exam: CompanyExam;
  readonly canProctor: boolean;
}

/** 공고에 연결한 평가의 실제 응시 상태. 영상과 의심 장면은 감독 현황판에서 본다. */
export function InviteStatus({ exam, canProctor }: InviteStatusProps) {
  const [filter, setFilter] = useState<InviteState | null>(null);
  const [notice, setNotice] = useState('');
  const router = useRouter();
  const refresh = useEffectEvent(() => {
    if (document.visibilityState === 'visible') {
      router.refresh();
    }
  });
  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const isRecorded = canProctor && exam.isProctored;
  const isOpen = exam.state === 'open';
  const rows = exam.applicants.map((applicant) => ({
    applicant,
    state: getInviteState(applicant),
  }));
  const shown = rows.filter(({ state }) => !filter || state === filter);
  const waiting = isOpen
    ? rows.flatMap(({ applicant, state }) =>
        state === '응시 전' && applicant.inviteToken !== null
          ? { name: applicant.name, token: applicant.inviteToken }
          : [],
      )
    : [];

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(
        waiting
          .map(({ name, token }) => name + '\t' + createInviteUrl(token))
          .join('\n'),
      );
      setNotice(waiting.length + '명의 응시 링크를 복사했습니다.');
    } catch {
      setNotice('복사하지 못했습니다. 지원자마다 링크를 복사해 주세요.');
    }
  }

  return (
    <div className="mt-4 grid gap-4">
      <p className="text-cell text-muted">
        {exam.name} · {isOpen ? exam.endsOn + '까지' : '응시 기간 종료'} ·{' '}
        {exam.isProctored ? '감독 녹화' : '감독 없음'}
      </p>
      <div
        role="group"
        aria-label="응시 상태"
        className="flex flex-wrap items-center gap-2"
      >
        {[null, ...INVITE_STATES].map((state) => {
          const count = rows.filter((row) => !state || row.state === state);
          return (
            <button
              key={state ?? '전체'}
              type="button"
              aria-pressed={filter === state}
              onClick={() => setFilter(state)}
              className="label-button min-h-control-sm rounded-control border border-line px-3 text-body tabular-nums aria-pressed:bg-blue-bg aria-pressed:text-blue-hover"
            >
              {state ?? '전체'} {count.length}
            </button>
          );
        })}
      </div>
      <ul className="m-0 grid max-h-[45dvh] list-none divide-y divide-line overflow-y-auto border-y border-line p-0">
        {shown.map(({ applicant, state }) => (
          <li
            key={applicant.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3"
          >
            <span className="flex flex-wrap items-baseline gap-x-3">
              <strong className="text-ink">{applicant.name}</strong>
              <span className="text-caption text-muted">{state}</span>
            </span>
            <span className="flex flex-wrap items-center gap-4">
              {state === '응시 전' && isOpen && applicant.inviteToken && (
                <CopyInvitation
                  name={applicant.name}
                  token={applicant.inviteToken}
                />
              )}
              {isRecorded && (state === '응시 중' || state === '응시 완료') && (
                <TextLink href={createRecordHref(exam.id, applicant.id)}>
                  감독 기록
                </TextLink>
              )}
              {state === '응시 완료' && (
                <TextLink href={createApplicantHref(exam.id, applicant.id)}>
                  평가 결과
                </TextLink>
              )}
            </span>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="py-6 text-center text-muted">
            이 상태의 지원자가 없습니다.
          </li>
        )}
      </ul>
      <p className="text-caption text-muted" role="status">
        {notice ||
          '이메일은 발송되지 않습니다. 응시 링크를 복사해 지원자에게 직접 전달해 주세요.'}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        {waiting.length > 0 && (
          <Button variant="primary" onClick={() => void copyAll()}>
            응시 전 {waiting.length}명 링크 모두 복사
          </Button>
        )}
        {isRecorded && (
          <ButtonLink href={'/company/exams/' + exam.id + '/monitor'}>
            감독 현황판 열기
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
