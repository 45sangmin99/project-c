'use client';

import { ApplicantReport } from '@/components/report/applicant-report';
import { ConditionList } from '@/components/report/condition-list';
import { EvidenceTimeline } from '@/components/report/evidence-timeline';
import { GrowthHistory } from '@/components/report/growth-history';
import { PracticeResult } from '@/components/report/practice-result';
import { ReportFooter } from '@/components/report/report-header';
import { ScoreEvidence } from '@/components/report/score-evidence';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import {
  applicantScores,
  conditions,
  evidences,
  JOB_TITLE,
  myScores,
  pastAttempts,
  records,
} from './samples';

export function ReportDemos({ notify }: DemoGroupProps) {
  return (
    <Group title="리포트">
      <Demo name="PracticeResult, ReportHeader, ScoreRadar, Takeaways, ProblemFeedback">
        <PracticeResult
          tags={[JOB_TITLE, 'Claude Code']}
          scores={myScores}
          strength={{
            skill: '검증',
            score: myScores.검증,
            title: '빠진 주문을 찾아냈어요',
            description:
              '보고서에서 B-42가 빠진 걸 발견하고, 수정한 뒤 두 주문의 합계가 24,000원인지 확인했어요.',
          }}
          improvement={{
            skill: '설계',
            score: myScores.설계,
            title: '처음부터 중복 기준을 알려 주세요',
            description:
              '담당자에게 확인한 기준이 첫 요청에서 빠졌어요. 다음에는 아래처럼 예외까지 함께 알려 주세요.',
            suggestion:
              '주문 번호가 같을 때만 한 건으로 세고, 금액이 같아도 번호가 다르면 각각 더해 줘.',
          }}
          feedbackAction={(formData) =>
            notify(`별점 ${String(formData.get('rating'))}점을 남겼어요.`)
          }
        />
      </Demo>
      <Demo name="ApplicantReport, ScoreEvidence">
        <ApplicantReport
          applicant="지원자 A"
          details={['데이터 엔지니어', JOB_TITLE]}
          tags={['채용 과제 H1', 'Codex']}
          scores={applicantScores}
          evidences={evidences}
        />
      </Demo>
      <Demo name="ScoreEvidence (판단 불가)" className={styles.narrow}>
        <ScoreEvidence skill="이해도" evidence={null} />
      </Demo>
      <Demo name="ConditionList">
        <ConditionList conditions={conditions} />
      </Demo>
      <Demo name="EvidenceTimeline">
        <EvidenceTimeline records={records} />
      </Demo>
      <Demo name="GrowthHistory">
        <GrowthHistory attempts={pastAttempts} />
      </Demo>
      <Demo name="ReportFooter">
        <ReportFooter rubricVersion={2} />
      </Demo>
    </Group>
  );
}
