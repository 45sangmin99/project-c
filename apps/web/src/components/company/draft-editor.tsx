'use client';

import { notFound } from 'next/navigation';
import { useState } from 'react';
import type { ExamDraft } from './exam-draft';
import { ExamForm, type ExamFormProps } from './exam-form';
import { useExamSession } from './exam-session';

interface DraftEditorProps extends Omit<ExamFormProps, 'draft'> {
  readonly draftId: string;
  /** 서버에 저장한 초안. 없으면 null이다. */
  readonly savedDraft: ExamDraft | null;
}

/** 이 브라우저에서 저장한 초안이 있으면 먼저 연다. 시험을 만들고 나면 초안이 아니므로 열지 않는다. */
export function DraftEditor({
  draftId,
  savedDraft,
  ...formProps
}: DraftEditorProps) {
  const { drafts, createdExams } = useExamSession();
  // 저장하거나 시험을 만드는 동안 입력한 값이 바뀌지 않도록 처음에 한 번만 고른다.
  const [draft] = useState(() =>
    createdExams.some(({ id }) => id === draftId)
      ? null
      : (drafts.find(({ id }) => id === draftId) ?? savedDraft),
  );
  if (!draft) {
    notFound();
  }
  return <ExamForm draft={draft} {...formProps} />;
}
