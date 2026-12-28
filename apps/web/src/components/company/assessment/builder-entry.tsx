'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Assessment } from '@project-c/contracts';
import { BackLink, EmptyState } from '../../ui/layout';
import { AssessmentBuilder } from '../builder/assessment-builder';
import { blankAssessment } from './examples';
import { saveAssessment } from './workspace';
import { useWorkspace } from './use-workspace';

interface BuilderEntryProps {
  readonly draftId?: string;
  readonly sourceId?: string;
}
export function BuilderEntry({ draftId, sourceId }: BuilderEntryProps) {
  const { workspace, save, error } = useWorkspace();
  const router = useRouter();
  const prior = workspace?.assessments.find(
    (item) => item.id === (draftId ?? sourceId),
  );
  function commit(assessment: Assessment) {
    if (save((current) => saveAssessment(current, assessment))) {
      router.replace(
        '/company/exams?mode=trial&' +
          new URLSearchParams(
            assessment.status === 'draft'
              ? { tab: 'draft' }
              : { exam: assessment.id },
          ),
      );
    }
  }
  return (
    <main className="container py-8">
      <div className="mb-4">
        <BackLink href="/company/exams?mode=trial">평가 목록</BackLink>
      </div>
      {error && (
        <p role="alert" className="my-3 text-red">
          {error}
        </p>
      )}
      {workspace &&
        ((draftId && prior?.status !== 'draft') || (sourceId && !prior) ? (
          <EmptyState
            title="초안을 열 수 없어요"
            description="이 브라우저에 저장된 초안을 선택해 주세요."
          />
        ) : (
          <LocalBuilder
            key={draftId ?? sourceId ?? 'new'}
            prior={prior}
            onSave={commit}
          />
        ))}
    </main>
  );
}

function LocalBuilder({
  prior,
  onSave,
}: {
  readonly prior?: Assessment;
  readonly onSave: (assessment: Assessment) => void;
}) {
  const [initial] = useState(() => {
    if (prior?.status === 'draft') {
      return prior;
    }
    const fresh = blankAssessment('local-' + crypto.randomUUID(), new Date());
    if (!prior) {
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
  return <AssessmentBuilder initial={initial} onSave={onSave} />;
}
