'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type {
  Assessment,
  AssessmentData,
  CompanyExams,
  SaveAssessment,
} from '@project-c/contracts';
import { Select } from '../../ui/fields';
import { BackLink, EmptyState } from '../../ui/layout';
import { AssessmentBuilder } from '../builder/assessment-builder';
import { blankAssessment } from './examples';
import { saveAssessment } from './workspace';
import { useWorkspace } from './use-workspace';

const EMPTY = { assessments: [], attempts: [], reviews: [] };

type Opening = {
  id: string;
  title: string;
  description: string;
  idealCandidate: string;
  back: string;
};
interface BuilderEntryProps {
  readonly opening?: Opening;
  readonly canProctor?: boolean;
  readonly organizations?: CompanyExams['organizations'];
  readonly data?: AssessmentData;
  readonly draftId?: string;
  readonly sourceId?: string;
}
export function BuilderEntry({
  opening,
  draftId,
  canProctor = false,
  sourceId,
  organizations,
  data,
}: BuilderEntryProps) {
  const online = !!organizations;
  const {
    workspace,
    save,
    error: storageError,
  } = useWorkspace(online ? (data ?? EMPTY) : undefined);
  const [organizationId, setOrganizationId] = useState(
    (draftId && data?.owners[draftId]) || organizations?.[0]?.id || '',
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const error = message || storageError;
  const router = useRouter();
  const prior = workspace?.assessments.find(
    (item) => item.id === (draftId ?? sourceId),
  );
  async function commit(assessment: Assessment) {
    if (busy) {
      return;
    }
    setMessage('');
    const params = new URLSearchParams();
    if (online) {
      setBusy(true);
      try {
        const input: SaveAssessment = {
          openingId: opening?.id,
          assessment,
          revision: data?.revisions[assessment.id] ?? 0,
          organizationId,
        };
        const response = await fetch('/api/company/assessments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        if (!response.ok) {
          setMessage(
            response.status === 409
              ? '다른 곳에서 먼저 저장했습니다. 목록에서 다시 열어 주세요.'
              : '평가를 저장하지 못했습니다. 기업 권한과 입력값을 확인해 주세요.',
          );
          setBusy(false);
          return;
        }
      } catch {
        setBusy(false);
        setMessage('서버에 연결할 수 없습니다. 다시 시도해 주세요.');
        return;
      }
    } else {
      if (!save((current) => saveAssessment(current, assessment))) {
        return;
      }
      params.set('mode', 'trial');
    }
    if (assessment.status === 'draft') {
      params.set('tab', 'draft');
    } else {
      params.set('exam', assessment.id);
    }
    router.replace(opening?.back ?? '/company/exams?' + params);
    router.refresh();
  }
  return (
    <main className="container py-8">
      <div className="mb-4">
        <BackLink
          href={
            opening?.back ??
            (online ? '/company/exams' : '/company/exams?mode=trial')
          }
        >
          {opening?.title ?? '평가 목록'}
        </BackLink>
      </div>
      {organizations && (
        <label className="mb-4 flex flex-wrap items-center gap-3 text-cell">
          <span>평가 기업</span>
          {organizations.length > 1 ? (
            <div className="w-side max-w-full">
              <Select
                aria-label="평가 기업"
                value={organizationId}
                disabled={!!draftId || busy}
                onChange={(event) => setOrganizationId(event.target.value)}
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : (
            <strong>{organizations[0]?.name}</strong>
          )}
        </label>
      )}
      {error && (
        <p role="alert" className="my-3 text-red">
          {error}
        </p>
      )}
      {workspace &&
        ((draftId && prior?.status !== 'draft') || (sourceId && !prior) ? (
          <EmptyState
            title="초안을 열 수 없어요"
            description="평가 목록에서 저장한 초안을 선택해 주세요."
          />
        ) : (
          <BuilderDraft
            opening={opening}
            key={draftId ?? sourceId ?? 'new'}
            prior={prior}
            canProctor={canProctor}
            online={online}
            busy={busy}
            onSave={(assessment) => {
              void commit(assessment);
            }}
          />
        ))}
    </main>
  );
}

function BuilderDraft({
  opening,
  prior,
  onSave,
  online,
  canProctor,
  busy,
}: {
  readonly opening?: Opening;
  readonly prior?: Assessment;
  readonly online: boolean;
  readonly canProctor: boolean;
  readonly busy: boolean;
  readonly onSave: (assessment: Assessment) => void;
}) {
  const [initial] = useState(() => {
    if (prior?.status === 'draft') {
      return prior;
    }
    const fresh = blankAssessment(
      (online ? '' : 'local-') + crypto.randomUUID(),
      new Date(),
    );
    if (!prior) {
      if (opening)
        return {
          ...fresh,
          jobRole: opening.title.slice(0, 100),
          jobDescription: opening.description,
          idealCandidate: opening.idealCandidate,
        };
      return fresh;
    }
    return {
      ...prior,
      id: fresh.id,
      version: prior.version + 1,
      status: fresh.status,
      step: fresh.step,
      applicants: [],
      deadline: fresh.deadline,
      updatedAt: fresh.updatedAt,
    };
  });
  return (
    <AssessmentBuilder
      hasOpening={!!opening}
      canProctor={canProctor}
      online={online}
      busy={busy}
      initial={initial}
      onSave={onSave}
    />
  );
}
