'use client';

import { useState } from 'react';
import type {
  ConditionDraft,
  VerifyCheck,
} from '@/components/author/authored-problem';
import { ConditionFields } from '@/components/author/condition-fields';
import { ProblemStats } from '@/components/author/problem-stats';
import { VerifyChecks } from '@/components/author/verify-checks';
import { ApplicantCompare } from '@/components/company/applicant-compare';
import { InviteTable } from '@/components/company/invite-table';
import { WeightSliders } from '@/components/company/weight-sliders';
import { AgreementTable } from '@/components/operator/agreement-table';
import { BlindCompare } from '@/components/operator/blind-compare';
import { ReviewRow } from '@/components/operator/review-row';
import { SandboxStatus } from '@/components/operator/sandbox-status';
import type { SkillWeights } from '@/components/report/skills';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import { applicants, TITLE, weights } from './samples';

const CHECKS: readonly VerifyCheck[] = [
  {
    id: 'correct',
    group: 'grader',
    status: 'passed',
    result: '정답 예시 1개가 통과했습니다',
    description: '숨긴 데이터로 실행했습니다.',
    failure: null,
  },
  {
    id: 'wrong',
    group: 'grader',
    status: 'failed',
    result: '오답 예시 1개가 통과했습니다',
    description: '떨어져야 하는 예시입니다. 채점기를 고쳐 주세요.',
    failure: null,
  },
  {
    id: 'related',
    group: 'client',
    status: 'passed',
    result: '관련된 질문 8개에 맞는 조건을 알려 줬습니다',
    description: '조건마다 질문 2개로 확인했습니다.',
    failure: null,
  },
];

const INITIAL_CONDITIONS: readonly ConditionDraft[] = [
  {
    id: 1,
    topic: '상담원 수',
    answer: '점심시간에는 상담원이 절반만 남는다',
  },
  {
    id: 2,
    topic: '문의 종류',
    answer: '환불 문의는 다른 문의보다 두 배 오래 걸린다',
  },
];

export function ManagementDemos({ notify }: DemoGroupProps) {
  return (
    <>
      <Group title="기업">
        <CompanyDemos />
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

function CompanyDemos() {
  const [currentWeights, setCurrentWeights] = useState<SkillWeights>(weights);
  const [invitedNames, setInvitedNames] = useState(['지원자 A', '지원자 B']);
  return (
    <>
      <Demo name="InviteTable">
        <InviteTable
          names={invitedNames}
          endsOn="2027-01-17"
          onRemove={(name) =>
            setInvitedNames(invitedNames.filter((item) => item !== name))
          }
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
  const [conditions, setConditions] = useState(INITIAL_CONDITIONS);
  return (
    <>
      <Demo name="ConditionFields">
        <ConditionFields conditions={conditions} onChange={setConditions} />
      </Demo>
      <Demo name="VerifyChecks">
        <VerifyChecks
          checks={CHECKS}
          blockedReason="모두 통과해야 공개를 신청할 수 있습니다."
          onRun={() => notify('공개 전 확인을 다시 합니다.')}
          onRequestPublish={() => notify('공개를 신청했어요.')}
        />
      </Demo>
      <Demo name="ProblemStats">
        <ProblemStats
          attemptCount={48}
          attemptNote="지금 공개한 버전의 풀이입니다."
          completedCount={35}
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
