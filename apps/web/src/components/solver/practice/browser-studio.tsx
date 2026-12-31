'use client';

import { useCallback, useEffect, useState } from 'react';
import type { WorkspaceStatus } from '@project-c/contracts';
import { Button } from '../../ui/button';
import { useBrowserLink } from './use-browser-link';
import { WorkDesktopView } from './work-desktop';
import type { PracticeProps } from './practice-workspace';
import { ResultLayout, SubmittedFilesView } from './file-panes';

export function BrowserStudio({
  problem,
  minutes,
}: {
  readonly problem: PracticeProps;
  readonly minutes: number | null;
}) {
  const [start] = useState(() => Date.now());
  const [submitted, setSubmitted] = useState(false);
  const [selected, setSelected] = useState('');
  const answer = useCallback(
    (question: string, target: 'staff' | 'agent') => {
      const sections = problem.sections ?? [];
      const section =
        sections.find((s) => question.includes(s.title)) ??
        sections.find((s) =>
          s.title.includes(/검증|테스트|실행/.test(question) ? '실행' : '요구'),
        ) ??
        sections[0];
      if (target === 'staff')
        return problem.request || '공개된 지문과 제출 조건을 확인해 주세요.';
      const task = section
        ? [section.title, section.intro, section.items[0]]
            .filter(Boolean)
            .join('\n')
        : problem.request;
      return [
        task?.slice(0, 900),
        '예시 답변입니다. 실제 AI와 작업하려면 가상환경에서 연습하세요.',
      ]
        .filter(Boolean)
        .join('\n\n');
    },
    [problem],
  );
  const { link, documents } = useBrowserLink(
    () => [
      {
        path: 'PROBLEM.md',
        text: [
          '# ' + problem.title,
          problem.request,
          ...(problem.sections ?? []).map((s) =>
            ['## ' + s.title, s.intro, ...s.items].filter(Boolean).join('\n\n'),
          ),
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    ],
    answer,
  );
  const duration = minutes ? minutes * 60_000 : 0;
  useEffect(() => {
    if (!duration) return;
    const timer = setTimeout(
      () => setSubmitted(true),
      Math.max(0, start + duration - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [start, duration]);
  if (submitted)
    return (
      <ResultLayout
        title={problem.title}
        problemId={problem.problemId}
        heading="자유 연습을 마쳤어요"
      >
        <section className="grid gap-4">
          <p>
            이 탭에서 작성한 파일 {documents.length}개와 AI에게 보낸 요청{' '}
            {link.current.messages.filter((m) => m.role === 'user').length}건을
            확인했습니다. 서버에 제출되거나 채점되지 않습니다.
          </p>
          <SubmittedFilesView
            files={link.files}
            open={setSelected}
            file={documents.find((d) => d.path === selected) ?? null}
            loading={false}
            notice=""
          />
          <Button className="w-fit" onClick={() => location.reload()}>
            새로 연습하기
          </Button>
        </section>
      </ResultLayout>
    );
  const attempt: WorkspaceStatus = {
    attemptId: 'preview',
    problemId: problem.problemId,
    state: 'RUNNING',
    loginReady: true,
    prepareUntil: null,
    extended: false,
    pausedAt: null,
    faultAt: null,
    deadlineAt: duration ? new Date(start + duration).toISOString() : null,
    serverTime: new Date(start).toISOString(),
    provider: 'raon',
    model: 'RAON',
    submissionId: null,
    fallbackAt: null,
    logsIncomplete: false,
    notice: null,
    submissionLimit: 100 * 1024 * 1024,
    generation: 1,
  };
  return (
    <WorkDesktopView
      problem={problem}
      attempt={attempt}
      offset={0}
      serverNotice=""
      link={link}
      local={{
        preview: true,
        onExit: () => window.location.assign('/problems/' + problem.problemId),
        onSubmit: () => setSubmitted(true),
      }}
    />
  );
}
