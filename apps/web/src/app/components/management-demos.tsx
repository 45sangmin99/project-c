'use client';

import { useState } from 'react';
import { ConditionFields } from '@/components/author/condition-fields';
import { ProblemStats } from '@/components/author/problem-stats';
import {
  VerifyChecks,
  type VerifyCheck,
} from '@/components/author/verify-checks';
import { ApplicantCompare } from '@/components/company/applicant-compare';
import { ExamForm } from '@/components/company/exam-form';
import { InviteTable } from '@/components/company/invite-table';
import { WeightSliders } from '@/components/company/weight-sliders';
import { AgreementTable } from '@/components/operator/agreement-table';
import { BlindCompare } from '@/components/operator/blind-compare';
import { BlindGrading } from '@/components/operator/blind-grading';
import { ReviewRow } from '@/components/operator/review-row';
import { SandboxStatus } from '@/components/operator/sandbox-status';
import type { SkillWeights } from '@/components/report/skills';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import { applicants, invites, TITLE, weights } from './samples';

const INITIAL_CHECKS: readonly VerifyCheck[] = [
  { id: 'answer', result: '정답 예시가 통과함', hasPassed: true },
  {
    id: 'wrong-answer',
    result: '오답 예시가 통과함',
    hasPassed: false,
    description: '떨어져야 하는 예시입니다. 검사 프로그램을 고쳐 주세요.',
  },
  {
    id: 'client',
    result: '고객이 규칙대로 답함',
    hasPassed: true,
    description: '확인 질문 24개를 모두 통과했습니다.',
  },
];

export function ManagementDemos({ notify }: DemoGroupProps) {
  return (
    <>
      <Group title="기업">
        <CompanyDemos notify={notify} />
      </Group>
      <Group title="출제">
        <AuthorDemos notify={notify} />
      </Group>
      <Group title="운영">
        <OperatorDemos notify={notify} />
      </Group>
    </>
  );
}

function CompanyDemos({ notify }: DemoGroupProps) {
  const [currentWeights, setCurrentWeights] = useState<SkillWeights>(weights);
  return (
    <>
      <Demo name="ExamForm" className={styles.narrow}>
        <ExamForm
          problems={[{ value: '1007', label: TITLE }]}
          models={[{ value: 'sonnet', label: 'Claude Sonnet 5.6' }]}
          action={(formData) =>
            notify(`“${String(formData.get('name'))}” 시험을 만들었어요.`)
          }
          onCancel={() => notify('시험 만들기를 취소했어요.')}
        />
      </Demo>
      <Demo name="InviteTable">
        <InviteTable
          invites={invites}
          onCopyLink={() => notify('응시 링크를 복사했어요.')}
        />
      </Demo>
      <Demo name="WeightSliders" className={styles.narrow}>
        <WeightSliders weights={currentWeights} onChange={setCurrentWeights} />
      </Demo>
      <Demo name="ApplicantCompare">
        <ApplicantCompare applicants={applicants} weights={currentWeights} />
      </Demo>
    </>
  );
}

function AuthorDemos({ notify }: DemoGroupProps) {
  const [checks, setChecks] = useState(INITIAL_CHECKS);

  function retry(checkId: string): void {
    setChecks(
      checks.map((check) =>
        check.id === checkId
          ? { id: checkId, result: '오답 예시가 떨어짐', hasPassed: true }
          : check,
      ),
    );
  }

  return (
    <>
      <Demo name="ConditionFields">
        <ConditionFields
          initialConditions={[
            {
              topic: '상담원 수',
              answer: '점심시간에는 상담원이 절반만 남는다',
            },
            {
              topic: '문의 종류',
              answer: '환불 문의는 다른 문의보다 두 배 오래 걸린다',
            },
          ]}
        />
      </Demo>
      <Demo name="VerifyChecks" className={styles.narrow}>
        <VerifyChecks
          checks={checks}
          onRetry={retry}
          onRequestPublish={() => notify('공개를 신청했어요.')}
        />
      </Demo>
      <Demo name="ProblemStats">
        <ProblemStats
          attemptCount={48}
          completionRate={72}
          averageRating={4.2}
          discrimination={null}
          gradingStability={null}
        />
      </Demo>
    </>
  );
}

function OperatorDemos({ notify }: DemoGroupProps) {
  return (
    <>
      <Demo name="ReviewRow">
        <ReviewRow
          title={TITLE}
          job="개발"
          version={1}
          author="doyeon"
          rejectionReason={null}
          onApprove={() => notify('문제를 승인했어요.')}
          onReject={() => notify('돌려보내는 이유를 받습니다.')}
        />
        <ReviewRow
          title="겹치지 않는 회의 시간 찾기"
          job="개발"
          version={2}
          author="doyeon"
          rejectionReason="시작 파일에 실행 방법을 적어 주세요."
          onApprove={() => notify('문제를 승인했어요.')}
          onReject={() => notify('돌려보내는 이유를 받습니다.')}
        />
      </Demo>
      <Demo name="BlindGrading" className={styles.narrow}>
        <BlindGrading
          submissionLabel="제출물 07"
          graderLabel="채점자 2"
          criteria={[
            { id: 'duplicate', name: '중복 판별 기준', maxPoints: 50 },
            { id: 'exception', name: '예외 조건 설계', maxPoints: 50 },
          ]}
          action={() => notify('채점을 제출했어요.')}
        />
      </Demo>
      <Demo name="AgreementTable" className={styles.narrow}>
        <AgreementTable
          agreements={[
            { criterion: '중복 판별 기준', aiAndHuman: 85, betweenHumans: 90 },
            { criterion: '예외 조건 설계', aiAndHuman: 70, betweenHumans: 75 },
          ]}
          submissionCount={20}
          graderCount={3}
        />
      </Demo>
      <Demo name="BlindCompare">
        <BlindCompare
          problemA="매장마다 재고가 안 맞아요. 어디서 틀어지는지 찾아 주세요."
          problemB="매장 재고를 관리하는 프로그램을 만들어 주세요."
          onChoose={() => notify('선택을 저장했어요.')}
        />
      </Demo>
      <Demo name="SandboxStatus">
        <SandboxStatus
          runningCount={312}
          startupSeconds={4.1}
          averageMemoryGb={1.4}
          hourlyCostUsd={5.2}
        />
      </Demo>
    </>
  );
}
