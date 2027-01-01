'use client';

import type { ProctoringRecord } from '@project-c/contracts';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Tabs } from '../ui/tabs';
import { DeskReview } from './desk/desk-review';
import { DiscardedRecording } from './discarded-recording';
import { IdentityReview } from './identity/identity-review';
import { findRecord } from './proctoring-api';
import { canRecordGrow, RECORD_REFRESH_MS } from './record-refresh';
import { readSceneKey } from './record-href';
import { RecordingPlayer } from './recording-player';
import { CompleteReview } from './retention/complete-review';
import { announceDiscard, onDiscard } from './retention/discard-signal';
import { describeFiles } from './retention/retention-text';

type ReviewState =
  | { readonly status: 'loading' | 'missing' | 'failed' }
  | { readonly status: 'ready'; readonly record: ProctoringRecord };

const MESSAGES = {
  loading: '감독 기록을 불러오고 있습니다.',
  missing: '녹화한 감독 기록이 없습니다.',
  failed: '감독 기록을 불러오지 못했습니다. 잠시 뒤에 새로고침해 주세요.',
} as const;

type ReviewTab = 'scenes' | 'preparation';

const TABS = [
  { value: 'scenes', label: '영상과 의심 장면' },
  { value: 'preparation', label: '시작 전 확인' },
] as const;

interface RecordingReviewProps {
  readonly inviteToken: string;
}

/** 감독 기록 화면의 내용. 기록이 없으면 안내 하나만 보여 준다. */
export function RecordingReview({ inviteToken }: RecordingReviewProps) {
  const [state, setState] = useState<ReviewState>({ status: 'loading' });
  const [discardCount, setDiscardCount] = useState(0);
  const [tab, setTab] = useState<ReviewTab>('scenes');

  useEffect(() => onDiscard(() => setDiscardCount((count) => count + 1)), []);

  useEffect(() => {
    let isCurrent = true;
    findRecord(inviteToken)
      .then((record): ReviewState =>
        record ? { status: 'ready', record } : { status: 'missing' },
      )
      .catch((error: unknown): ReviewState => {
        reportError(error);
        return { status: 'failed' };
      })
      .then((nextState) => {
        if (isCurrent) {
          setState(nextState);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [inviteToken, discardCount]);

  const record = state.status === 'ready' ? state.record : null;
  const filesStatus = record?.files.status;
  const lastStatusRef = useRef(filesStatus);
  useEffect(() => {
    // 처음 읽은 것은 다른 칸도 함께 읽었으므로 알리지 않는다.
    if (lastStatusRef.current && lastStatusRef.current !== filesStatus) {
      announceDiscard();
    }
    lastStatusRef.current = filesStatus;
  }, [filesStatus]);

  useEffect(() => {
    if (!record) {
      return;
    }
    if (!canRecordGrow(record, Date.now())) {
      return;
    }
    let isCurrent = true;
    let timer = setTimeout(refresh, RECORD_REFRESH_MS);
    function refresh(): void {
      findRecord(inviteToken)
        .catch(() => null)
        .then((next) => {
          if (!isCurrent) {
            return;
          }
          if (next) {
            setState({ status: 'ready', record: next });
          } else {
            // 다시 읽지 못하면 보던 기록을 그대로 두고 다음에 또 읽는다.
            timer = setTimeout(refresh, RECORD_REFRESH_MS);
          }
        })
        .catch(reportError);
    }
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [record, inviteToken]);

  async function refreshNow(): Promise<ProctoringRecord | null> {
    const next = await findRecord(inviteToken).catch((error: unknown) => {
      reportError(error);
      return null;
    });
    if (next) {
      setState({ status: 'ready', record: next });
    }
    return next;
  }

  if (state.status !== 'ready') {
    return (
      <p role="status" className="text-chat mt-8">
        {MESSAGES[state.status]}
      </p>
    );
  }
  const { record: current } = state;
  const isKept = current.files.status === 'kept';
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-chat">
          점수에 넣지 않습니다. 자동 확인은 자주 틀리니 영상을 직접 보고 판단해
          주세요.
          {isKept && ` ${describeFiles(current.files, Date.now())}`}
        </p>
        {isKept && <CompleteReview record={current} onRefresh={refreshNow} />}
      </div>
      <div className="mt-4">
        <Tabs label="볼 기록" options={TABS} value={tab} onChange={setTab} />
      </div>
      {tab === 'scenes' ? (
        isKept ? (
          <RecordingPlayer
            record={current}
            sceneKey={readSceneKey(location.search)}
            onRefresh={refreshNow}
          />
        ) : (
          <DiscardedRecording record={current} />
        )
      ) : (
        <>
          <Section title="본인 확인">
            <IdentityReview inviteToken={inviteToken} />
          </Section>
          <Section title="책상과 배치">
            <DeskReview inviteToken={inviteToken} />
          </Section>
        </>
      )}
    </>
  );
}

interface SectionProps {
  readonly title: string;
  readonly children: ReactNode;
}

function Section({ title, children }: SectionProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="mt-7 max-w-result">
      <h2 id={titleId} className="title-section mb-2">
        {title}
      </h2>
      {children}
    </section>
  );
}
