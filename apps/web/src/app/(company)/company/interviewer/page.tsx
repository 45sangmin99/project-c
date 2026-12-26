import { IconFileText, IconShieldCheck } from '@tabler/icons-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findSampleProblem } from '@/app/sample-problems';
import { REFERENCE_SCORE } from '@/components/report/result-radar';
import { Icon } from '@/components/ui/icon';
import { BackLink } from '@/components/ui/layout';
import { CandidateDirectory } from './candidate-directory';

export const metadata: Metadata = {
  title: '면접관 화면 · 지원자 역량 비교 · AI 백준',
};

export default function InterviewerPage() {
  const problem = findSampleProblem('1003');
  if (!problem) {
    notFound();
  }

  return (
    <main className="container pt-8 pb-18">
        <BackLink href="/problems">문제 목록</BackLink>
      <div className="mt-5 mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
        <div>
          <p className="label-field flex items-center gap-2 text-pass-ink">
            <Icon icon={IconShieldCheck} />
            면접관 화면
          </p>
          <h1 className="title-page mt-2">지원자 역량 비교</h1>
        </div>
        <div className="grid justify-items-end gap-2 max-md:justify-items-start">
          <p className="label-field flex items-center gap-2">
            <Icon icon={IconFileText} className="text-muted" />
            {problem.title}
          </p>
          <p className="text-caption text-muted">
            데모 데이터 · 여섯 역량의 비교 기준은 각 {REFERENCE_SCORE}점입니다.
          </p>
        </div>
      </div>
      <CandidateDirectory />
    </main>
  );
}
