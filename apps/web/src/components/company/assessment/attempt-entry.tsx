'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import type {
  Attempt,
  AssessmentData,
  ExamOpening,
  ReviewAssessment,
} from '@project-c/contracts';
import { Button, TextLink } from '../../ui/button';
import { Select } from '../../ui/fields';
import { BackLink, EmptyState, Panel } from '../../ui/layout';
import { TrialWorkspace } from '../trial/trial-workspace';
import { AssessmentReport } from '../analysis/assessment-report';
import { createApplicantHref } from '../applicant-result';
import { findReturn } from '../return-path';
import { gradeTrial } from './evaluate';
import { toTrialExam } from './trial-exam';
import { getAttempts, isClosed, saveAttempt, reviewAttempt } from './workspace';
import { useWorkspace } from './use-workspace';

interface AttemptEntryProps {
  readonly server?: AssessmentData;
  /** 이 평가를 연결한 채용 공고 */
  readonly opening?: ExamOpening | null;
  readonly examId: string;
  readonly applicantId: string;
  readonly mode: 'trial' | 'report';
}

export function AttemptEntry({
  examId,
  applicantId,
  mode,
  server,
  opening,
}: AttemptEntryProps) {
  const router = useRouter();
  const params = useSearchParams();
  const { workspace, save, error } = useWorkspace(server);
  const [failure, setFailure] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [finished, setFinished] = useState(false);
  const exam = workspace?.assessments.find((item) => item.id === examId);
  const person = exam?.applicants.find((item) => item.id === applicantId);
  const back = new URLSearchParams(params);
  if (!server) {
    back.set('mode', 'trial');
  } else {
    back.delete('mode');
  }
  const destination = findReturn(back, examId, opening);
  back.set('exam', examId);
  const message = (error || failure) && (
    <p role="alert" className="container py-3 text-red">
      {error || failure}
    </p>
  );
  if (!workspace) {
    return (
      message || (
        <p role="status" className="container py-8">
          응시 정보를 불러오는 중입니다.
        </p>
      )
    );
  }
  if (!exam || exam.status === 'draft' || !person) {
    return (
      <main className="container py-8">
        <BackLink href="/company/exams?mode=trial">평가 목록</BackLink>
        <EmptyState
          title="응시 정보를 찾지 못했습니다"
          description="평가를 만든 브라우저에서 열어 주세요."
        />
      </main>
    );
  }
  const attempts = getAttempts(workspace, exam, applicantId);
  if (mode === 'report') {
    const completed = attempts.filter((item) => item.submittedAt !== null);
    const current =
      completed.find((item) => item.id === selectedId) ?? completed.at(0);
    if (!current) {
      return (
        <main className="container py-8">
          <BackLink href={destination.href}>{destination.label}</BackLink>
          <h1 className="title-page mt-4">{person.name}</h1>
          <p className="text-cell mt-1 text-muted">{exam.title}</p>
          <EmptyState
            title="아직 제출하지 않았습니다"
            description="응시를 마치면 리포트가 표시됩니다."
          />
        </main>
      );
    }
    const revisions = workspace.reviews.filter(
      (item) => item.attemptId === current.id,
    );
    return (
      <>
        {message}
        <div className="container pt-5">
          <div className="mx-auto flex max-w-result flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <span className="text-caption text-muted">
              {server
                ? '기업 평가 · 기록과 키워드로 채점'
                : current.id.startsWith('sample-')
                  ? '가상 예시'
                  : '모의 응시 · 기록과 키워드로 채점'}{' '}
              · 검토 이력 {revisions.length}건
            </span>
            {completed.length > 1 && (
              <label className="flex items-center gap-2 whitespace-nowrap">
                회차
                <Select
                  value={current.id}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {completed.map((row, index) => (
                    <option key={row.id} value={row.id}>
                      {completed.length - index}회 ·{' '}
                      {new Date(row.startedAt).toLocaleString('ko-KR')}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            <button
              type="button"
              className="label-button text-blue-hover"
              onClick={() => {
                const record = {
                  source: server
                    ? 'company'
                    : current.id.startsWith('sample-')
                      ? 'example'
                      : 'trial',
                  assessment: { ...exam, applicants: [person] },
                  attempt: current,
                  revisions,
                };
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(record, null, 2)], {
                    type: 'application/json',
                  }),
                );
                const link = document.createElement('a');
                link.href = url;
                link.download = 'sphinx-' + current.id + '.json';
                link.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              응시 기록 내보내기 (JSON)
            </button>
          </div>
        </div>
        <AssessmentReport
          key={current.id}
          assessment={exam}
          attempt={current}
          backHref={destination.href}
          backLabel={destination.label}
          onReview={async (results) => {
            if (!server) {
              return save((currentState) =>
                reviewAttempt(currentState, current, results),
              );
            }
            const result = results.find(
              (item) => !current.results.includes(item),
            );
            if (!result) {
              return false;
            }
            try {
              const body: ReviewAssessment = {
                revision: server.revisions[current.id],
                result,
              };
              const response = await fetch(
                `/api/company/assessments/${examId}/applicants/${applicantId}/review`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(body),
                },
              );
              if (!response.ok) {
                setFailure(
                  response.status === 409
                    ? '판정이 변경되었습니다. 새로고침 후 확인하세요.'
                    : '판정을 저장할 수 없습니다.',
                );
                return false;
              }
              setFailure('');
              router.refresh();
              return true;
            } catch {
              setFailure('서버 연결을 확인해 주세요.');
              return false;
            }
          }}
        />
      </>
    );
  }
  const recent = attempts.at(0);
  if (finished) {
    return (
      <p role="status" className="container py-8">
        제출한 답안으로 리포트를 여는 중입니다.
      </p>
    );
  }
  if (recent?.status === 'in-progress') {
    return (
      <>
        {message}
        <TrialWorkspace
          key={recent.id}
          exam={toTrialExam(exam)}
          attempt={recent}
          onSave={(next) => {
            const submitted = next.status === 'grading';
            const updated = submitted ? gradeTrial(exam, next) : next;
            if (save((current) => saveAttempt(current, updated)) && submitted) {
              setFinished(true);
              router.replace(
                createApplicantHref(examId, applicantId) +
                  '?' +
                  back.toString(),
              );
            }
          }}
        />
      </>
    );
  }
  const blocked = isClosed(exam);
  return (
    <main className="container py-8">
      <div className="mx-auto grid max-w-form gap-5">
        <BackLink href={destination.href}>{destination.label}</BackLink>
        <div>
          <p className="label-field text-blue-hover">
            팀 모의 응시 · {person.name}
          </p>
          <h1 className="title-page mt-2">{exam.title}</h1>
          <p className="text-cell text-muted mt-2">
            {exam.problems.length}문제 · {exam.timeLimitMinutes}분 ·{' '}
            {exam.deadline} 마감
          </p>
        </div>
        {toTrialExam(exam).problems.map((problem, i) => (
          <Panel key={problem.id}>
            <h2 className="title-sub">
              {i + 1}. {problem.title}
            </h2>
            <p className="mt-2">{problem.scenario}</p>
            {problem.requirements.length > 0 && (
              <p className="text-cell mt-3">
                <strong>필수 요구사항</strong>　
                {problem.requirements.join(' · ')}
              </p>
            )}
          </Panel>
        ))}
        <p className="rounded-panel bg-soft p-4 text-cell">
          시작하면 제한 시간이 흐르고 자료 열람, AI 대화, 도구 실행, 답안 수정
          내역과 제출 후 답변이 이 브라우저에 저장됩니다. 개인정보나 사내 자료를
          입력하지 마세요. 모의 응답이 기본입니다. Raon을 선택하면 공개 문제와
          자료, 현재 질문과 최근 네 번의 문답을 Raon으로 보냅니다. 제출 후에는
          답안의 표현과 작업 기록을 기준으로 모의 채점합니다.
        </p>
        {message}
        <div className="flex flex-wrap items-center justify-end gap-4">
          {recent && (
            <TextLink
              href={
                createApplicantHref(examId, applicantId) + '?' + back.toString()
              }
            >
              이전 리포트
            </TextLink>
          )}
          {blocked ? (
            <span>응시 기간이 끝났습니다.</span>
          ) : (
            <Button
              variant="primary"
              onClick={() => {
                const next: Attempt = {
                  id: crypto.randomUUID(),
                  assessmentId: exam.id,
                  assessmentVersion: exam.version,
                  applicantId,
                  startedAt: new Date().toISOString(),
                  status: 'in-progress',
                  submittedAt: null,
                  traces: [],
                  results: [],
                };
                if (save((current) => saveAttempt(current, next))) {
                  window.scrollTo(0, 0);
                }
              }}
            >
              응시 시작
            </Button>
          )}
        </div>
      </div>
    </main>
  );
}
