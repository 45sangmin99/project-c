'use client';

import type { ProctoringRecord } from '@project-c/contracts';
import { useState } from 'react';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { ActionRow } from '../../ui/layout';
import { isPendingRange } from '../flags/pending-faces';
import { completeReview } from '../proctoring-api';
import { canRecordGrow } from '../record-refresh';
import { announceDiscard } from './discard-signal';
import { formatDate } from './retention-text';

const ABANDONED = '응시를 끝내지 않고 나간 것으로 보입니다.';

interface CompleteReviewProps {
  readonly record: ProctoringRecord;
  /** 기록을 다시 읽어 화면을 바꾼다. 읽지 못하면 null을 돌려준다. */
  readonly onRefresh: () => Promise<ProctoringRecord | null>;
}

/** 담당자가 보관 기간을 기다리지 않고 영상과 사진을 폐기한다. */
export function CompleteReview({ record, onRefresh }: CompleteReviewProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  /** 그사이에 고른 판단과 늦게 온 장면까지 세도록, 열기 전에 기록을 다시 읽는다. */
  async function open(): Promise<void> {
    const latest = await onRefresh();
    if (latest) {
      // 그사이에 응시자가 돌아왔으면 버튼 대신 안내가 나온다.
      setIsOpen(!latest.isInProgress);
    } else {
      setMessage('감독 기록을 다시 읽지 못했습니다. 다시 눌러 주세요.');
    }
  }

  async function discard(): Promise<void> {
    try {
      await completeReview(record.id);
    } catch (error) {
      reportError(error);
      // 폐기하기로 적었지만 파일을 다 지우지 못했으면, 다시 읽은 기록에 그렇게 나온다.
      const latest = await onRefresh();
      if (latest === null || latest.files.status === 'kept') {
        setMessage('폐기하지 못했습니다. 다시 눌러 주세요.');
      }
      return;
    }
    if ((await onRefresh()) === null) {
      announceDiscard();
      setMessage('폐기했습니다. 결과를 보려면 새로고침해 주세요.');
    }
  }

  function run(action: () => Promise<void>): void {
    if (isBusy) {
      return;
    }
    setIsBusy(true);
    setMessage(null);
    action()
      .catch(reportError)
      .finally(() => setIsBusy(false));
  }

  const alert = (
    <p role="alert" className="text-chat mt-3 text-red empty:hidden">
      {message}
    </p>
  );
  return (
    <section aria-labelledby="complete-review" className="mt-9">
      <h3 id="complete-review" className="title-sub">
        검토 완료
      </h3>
      {record.isInProgress ? (
        <p className="text-chat mt-1">
          아직 응시하고 있어 검토를 완료할 수 없습니다. 끝내지 않고 나갔으면
          마지막 소식을 받은 지 30분 뒤부터 완료할 수 있습니다.
        </p>
      ) : (
        <>
          <p className="text-chat mt-1">
            {record.endedAt === null && `${ABANDONED} `}더 볼 필요가 없으면 보관
            기간을 기다리지 않고 영상과 사진을 바로 폐기할 수 있습니다. 장면과
            판단은 남습니다.
          </p>
          <div className="mt-3">
            <Button
              variant="danger"
              aria-disabled={isBusy}
              onClick={() => run(open)}
            >
              검토 완료하고 영상 폐기
            </Button>
          </div>
          {!isOpen && alert}
        </>
      )}
      <Dialog
        title="검토를 완료하고 영상을 폐기할까요?"
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
      >
        <DiscardSummary record={record} />
        {isOpen && alert}
        <ActionRow>
          <Button onClick={() => setIsOpen(false)}>취소</Button>
          <Button
            variant="danger"
            aria-disabled={isBusy}
            onClick={() => run(discard)}
          >
            {isBusy ? '폐기하는 중' : '영상과 사진 폐기'}
          </Button>
        </ActionRow>
      </Dialog>
    </section>
  );
}

interface DiscardSummaryProps {
  readonly record: Omit<ProctoringRecord, 'segments'>;
}

/** 무엇이 지워지고 무엇이 남는지 */
export function DiscardSummary({ record }: DiscardSummaryProps) {
  const { flags, expiresAt, endedAt, earlierAttemptCount, uncheckedFaces } =
    record;
  const uncountedCount = uncheckedFaces.filter(isPendingRange).length;
  const unjudgedCount = flags.filter(({ verdict }) => verdict === null).length;
  return (
    <>
      <p>
        <strong className="font-[670] text-ink">되돌릴 수 없습니다.</strong>{' '}
        폐기한 뒤에는 다시 볼 수 없고, 장면의 판단도 바꿀 수 없습니다.
      </p>
      {endedAt === null && (
        <p className="mt-3 font-medium text-caution-ink">
          {ABANDONED} 30분 넘게 영상과 휴대폰의 소식이 없습니다. 폐기하면
          지원자가 돌아와도 영상을 더 받지 않습니다.
        </p>
      )}
      {endedAt !== null && canRecordGrow(record, Date.now()) && (
        <p className="mt-3 font-medium text-caution-ink">
          아직 올라오는 영상이 있을 수 있습니다. 지금 폐기하면 그 구간은 ‘녹화
          끊김’으로 남습니다.
        </p>
      )}
      {uncountedCount > 0 && (
        <p className="mt-3 font-medium text-caution-ink">
          아직 웹캠의 얼굴을 확인하지 못한 구간이 {uncountedCount}개 있습니다.
          지금 폐기하면 그 구간에서 ‘얼굴 없음’과 ‘두 명 이상’을 찾지 못합니다.
        </p>
      )}
      {earlierAttemptCount > 0 && (
        <p className="mt-3 font-medium text-caution-ink">
          같은 초대로 먼저 시작한 응시 {earlierAttemptCount}개의 영상과 사진도
          함께 폐기합니다.
        </p>
      )}
      {unjudgedCount > 0 && (
        <p className="mt-3 font-medium text-caution-ink">
          아직 판단하지 않은 장면이 {unjudgedCount}개 있습니다.
        </p>
      )}
      <dl className="mt-4 divide-y divide-line-row border-y border-line leading-[1.7]">
        <div className="py-3">
          <dt className="label-field text-ink">바로 지우는 것</dt>
          <dd className="mt-1">
            화면, 웹캠과 마이크, 휴대폰 영상. 얼굴 사진과 신분증 사진. 책상과
            휴대폰 배치 사진, 책상과 주변 영상.
          </dd>
        </div>
        <div className="py-3">
          <dt className="label-field text-ink">
            {formatDate(expiresAt)}까지 남는 것
          </dt>
          <dd className="mt-1">
            의심 장면의 종류와 시각, 담당자의 판단, 웹캠에서 센 얼굴 수, 책상과
            배치를 확인한 결과.
          </dd>
        </div>
      </dl>
    </>
  );
}
