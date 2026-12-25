import { IconInfoCircle } from '@tabler/icons-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { useId, type ReactNode } from 'react';
import { sampleRecommendation } from '@/app/sample-problems';
import { findSampleReport } from '@/app/sample-reports';
import { ConditionList } from '@/components/report/condition-list';
import { EvidenceTimeline } from '@/components/report/evidence-timeline';
import { RealismQuestion } from '@/components/report/realism-question';
import { ScoreRadar } from '@/components/report/score-radar';
import { SkillEvidenceTabs } from '@/components/report/skill-evidence-tabs';
import { Takeaways } from '@/components/report/takeaways';
import { ButtonLink } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { BackLink, MetaLine } from '@/components/ui/layout';
import { formatDuration } from '@/lib/format-duration';

type ReportPageProps = PageProps<'/reports/[reportId]'>;

export async function generateMetadata({
  params,
}: ReportPageProps): Promise<Metadata> {
  const report = findSampleReport((await params).reportId);
  return report ? { title: `${report.problemTitle} 결과 · AI 백준` } : {};
}

export default async function ReportPage({ params }: ReportPageProps) {
  const report = findSampleReport((await params).reportId);
  if (!report) {
    notFound();
  }
  const { conditions, improvement } = report;
  const foundCount = conditions.filter(
    ({ result }) => result !== 'missed',
  ).length;
  return (
    <main className="container pt-[30px] pb-18">
      <div className="mx-auto max-w-[1000px]">
        <BackLink href="/activity">내 활동</BackLink>
        <h1 className="mt-3 mb-2.5 text-[1.875rem] leading-[1.35] font-[750] tracking-[-0.04em]">
          {report.problemTitle}
        </h1>
        <MetaLine>
          <span>개인 연습 결과</span>
          <span>{report.date}</span>
          <span>
            {report.timeLimitMinutes}분 중 {formatDuration(report.usedMinutes)}{' '}
            사용
          </span>
          <span>{report.tool}</span>
        </MetaLine>

        <div className="mt-[34px] grid grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)] items-start gap-x-13 gap-y-9 border-t border-line pt-9 max-lg:grid-cols-1">
          <section aria-labelledby="scores-title">
            <SectionHeading
              id="scores-title"
              title="역량별 점수"
              aside="각 100점 만점"
            />
            <ScoreRadar
              scores={report.scores}
              improvement={improvement.skill}
            />
          </section>
          <div>
            <Takeaways strength={report.strength} improvement={improvement} />
          </div>
        </div>

        <ReportSection
          title="채점 근거"
          aside={`채점 기준 버전 ${report.rubricVersion}`}
        >
          <SkillEvidenceTabs
            scores={report.scores}
            evidences={report.evidences}
            initialSkill={improvement.skill}
          />
        </ReportSection>
        <ReportSection
          title="고객의 숨은 조건"
          aside={`${conditions.length}개 중 ${foundCount}개를 알아냈습니다`}
        >
          <ConditionList conditions={conditions} />
        </ReportSection>
        <ReportSection
          title="행동 기록"
          aside="한 기록은 한 역량의 근거로만 씁니다"
        >
          <EvidenceTimeline records={report.records} />
        </ReportSection>

        {sampleRecommendation && (
          <section className="mt-13 flex flex-wrap items-center justify-between gap-x-10 gap-y-[18px] border-t border-line pt-9">
            <div>
              <h2 className="title-dialog">
                다음 연습: {sampleRecommendation.problem.title}
              </h2>
              <p className="text-reading mt-1.5">
                {sampleRecommendation.reason}
              </p>
            </div>
            <ButtonLink
              href={`/problems/${sampleRecommendation.problem.id}`}
              variant="primary"
              size="large"
            >
              문제 보기
            </ButtonLink>
          </section>
        )}
        <div className="mt-9">
          <RealismQuestion />
        </div>
        <p className="text-caption mt-7 flex items-start gap-2">
          <Icon icon={IconInfoCircle} size={16} className="mt-0.5" />이 리포트는
          작업 공간에 남은 기록으로 채점했습니다. 다른 기기에서 AI를 썼는지는
          확인할 수 없습니다.
        </p>
      </div>
    </main>
  );
}

interface SectionHeadingProps {
  readonly id: string;
  readonly title: string;
  readonly aside: string;
}

function SectionHeading({ id, title, aside }: SectionHeadingProps) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-[18px] gap-y-1">
      <h2 id={id} className="title-dialog">
        {title}
      </h2>
      <p className="text-caption text-muted">{aside}</p>
    </div>
  );
}

interface ReportSectionProps {
  readonly title: string;
  readonly aside: string;
  readonly children: ReactNode;
}

function ReportSection({ title, aside, children }: ReportSectionProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="mt-13 border-t border-line pt-9"
    >
      <SectionHeading id={titleId} title={title} aside={aside} />
      <div className="mt-3.5">{children}</div>
    </section>
  );
}
