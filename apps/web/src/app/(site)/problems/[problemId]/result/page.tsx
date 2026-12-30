import { exampleRounds } from '@/lib/server/replays/example-rounds';
import { requireLogin } from '@/lib/server/require-login';
import { assignedCases } from '@/lib/server/replays/assigned';
import { mean } from '@/lib/server/replays/catalog';
import { ExampleReport } from '@/components/solver/practice/example-report';
import { PracticeResult } from '@/components/problems/practice-result';
import {
  IconBulb,
  IconClock,
  IconMessages,
  IconSparkles,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getProblem } from '@/lib/practice-catalog';
import { usesWorkspace } from '@/lib/server/practice-environment';
import { getSampleQuestions } from '@/app/sample-problems';
import { sampleReports } from '@/app/sample-reports';
import type { SampleProblem } from '@/components/problems/problem';
import type { ActivityRecord } from '@/components/report/evidence-timeline';
import { ResultRadar } from '@/components/report/result-radar';
import { SubmissionReview } from '@/components/report/submission-review';
import { Icon } from '@/components/ui/icon';
import { BackLink, MetaLine, Note } from '@/components/ui/layout';
import { formatDuration } from '@/lib/format-duration';

export const metadata: Metadata = { title: '평가 리포트' };

// 이전 응시 기록이 없는 문제도 같은 레이아웃으로 보여 주기 위한 예시다.
function preview(problem: SampleProblem) {
  const report = sampleReports.find(
    (item) => item.problemTitle === problem.title,
  );
  if (report) {
    return {
      ...report,
      found: report.conditions.filter(
        (condition) => condition.result !== 'missed',
      ).length,
      total: report.conditions.length,
    };
  }

  const records: ActivityRecord[] = [
    {
      id: 'request',
      time: '14:03',
      kind: 'question',
      text: '지금 가장 먼저 해결했으면 하는 불편은 무엇인가요?',
      note: problem.request,
    },
    {
      id: 'input',
      time: '14:12',
      kind: 'instruction',
      text: '받은 자료의 열과 입력 예시를 정리하고, 값이 비어 있는 행을 찾아 줘.',
    },
    {
      id: 'verify',
      time: '14:38',
      kind: 'command',
      text: 'npm test',
      note: '기본 입력으로 실행한 결과를 확인했습니다.',
    },
  ];
  return {
    scores: {
      설계: 98,
      결과물: 83,
      '리소스 활용': 46,
      이해도: 92,
      검증: 32,
      소통: 72,
    },
    strength: {
      skill: '설계',
      description:
        '고객의 요청을 입력, 처리, 결과 확인으로 나누고 각 단계에서 필요한 자료를 정리했어요.',
    },
    improvement: {
      skill: '검증',
      description:
        '기본 예시에서는 결과를 확인했지만, 자료가 비거나 중복된 경우는 확인하지 않았어요.',
      suggestion:
        '입력 자료가 없을 때의 예상 결과를 먼저 적고 실제 동작과 비교해 줘.',
    },
    usedMinutes: Math.round(problem.timeLimitMinutes * 0.8),
    found: 6,
    total: 8,
    records,
  };
}

export default async function ResultPage({
  params,
  searchParams,
}: PageProps<'/problems/[problemId]/result'>) {
  const { problemId } = await params;
  const problem = await getProblem(problemId);
  if (!problem) {
    notFound();
  }
  const caseId = (await searchParams).case;
  if (caseId !== undefined) {
    if (typeof caseId !== 'string') notFound();
    const user = await requireLogin(
      '/problems/' + problemId + '/result?case=' + encodeURIComponent(caseId),
    );
    if (!user) notFound();
    const item = (await assignedCases(user.id)).find(
      (row) => row.id === caseId && row.problemId === problemId,
    );
    if (!item) notFound();
    return (
      <ExampleReport
        selectedRound={Number((await searchParams).round)}
        entries={exampleRounds(item)}
        problemId={problemId}
        title={problem.title}
        caseId={item.id}
        analysis={item.analysis}
        score={mean(item)}
        maximum={item.grade.maximum}
      />
    );
  }
  if (problem.practice) {
    const workspace = await usesWorkspace(
      problem.id,
      problem.practice.publication,
    );
    const browserRecord = (await searchParams).source === 'browser';
    return (
      <PracticeResult
        key={problem.id}
        id={problem.id}
        practice={problem.practice}
        workspace={workspace}
        browserRecord={browserRecord}
      />
    );
  }
  const { scores, strength, improvement, usedMinutes, found, total, records } =
    preview(problem);
  const chats = records.filter(({ kind }) => kind === 'question');
  const commands = records.filter(
    ({ kind }) => kind === 'instruction' || kind === 'command',
  );
  const stats = [
    {
      label: '풀이 시간',
      icon: IconClock,
      value: formatDuration(usedMinutes),
      detail: `제한 시간 ${problem.timeLimitMinutes}분`,
      max: problem.timeLimitMinutes,
      amount: usedMinutes,
    },
    {
      label: '대화와 명령',
      icon: IconMessages,
      value: `${chats.length + commands.length}회`,
      detail: `고객 채팅 ${chats.length}회 · CLI ${commands.length}회`,
    },
    {
      label: '확인한 조건',
      icon: IconBulb,
      value: `${found} / ${total}개`,
      detail: `놓친 조건 ${total - found}개`,
      max: total,
      amount: found,
    },
  ];

  return (
    <main className="container pt-8 pb-18">
      <div className="mx-auto max-w-result">
        <BackLink href="/problems">문제 목록</BackLink>
        <div className="mb-8 text-center">
          <p className="label-field text-blue-hover">평가 리포트</p>
          <h1 className="title-page mt-2 mb-3">{problem.title}</h1>
          <div className="flex justify-center">
            <MetaLine>
              <span>#{problem.id}</span>
              <span>{problem.client}</span>
              <span>{problem.difficulty}</span>
            </MetaLine>
          </div>
        </div>
        <section className="rounded-panel border border-line bg-surface px-9 py-7 max-md:px-5">
          <div className="grid grid-cols-[minmax(0,40%)_1fr] items-center gap-9 max-md:grid-cols-1 max-md:gap-6">
            <ResultRadar scores={scores} />
            <div className="border-l border-line pl-9 max-md:border-0 max-md:pl-0">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="title-section">나의 역량</h2>
                <span className="text-caption text-muted">데모 데이터</span>
              </div>
              <div className="border-b border-line pb-5">
                <h3 className="label-field flex items-center gap-2">
                  <span className="rounded-round bg-pass-bg px-2.5 py-1 text-caption text-pass-ink">
                    강점
                  </span>
                  {strength.skill}
                </h3>
                <p className="mt-2 leading-[1.7]">{strength.description}</p>
              </div>
              <div className="pt-5">
                <h3 className="label-field flex items-center gap-2">
                  <span className="rounded-round bg-retry-bg px-2.5 py-1 text-caption text-improve">
                    약점
                  </span>
                  {improvement.skill}
                </h3>
                <p className="mt-2 leading-[1.7]">{improvement.description}</p>
              </div>
            </div>
          </div>
          <div className="mt-6 flex gap-x-5 gap-y-2 border-t border-line pt-5 max-md:flex-col">
            <h2 className="label-field flex shrink-0 items-center gap-2">
              <Icon icon={IconSparkles} className="text-green" />
              다음 요청 예시
            </h2>
            <p>“{improvement.suggestion}”</p>
          </div>
        </section>
        <section
          className="my-5 grid grid-cols-3 gap-4 max-md:grid-cols-1 max-md:gap-3"
          aria-label="풀이 통계"
        >
          {stats.map(({ label, icon, value, detail, amount, max }) => (
            <div
              key={label}
              className="rounded-panel border border-line px-6 py-5"
            >
              <h2 className="label-field flex items-center gap-2">
                <Icon icon={icon} className="text-muted" />
                {label}
              </h2>
              <p className="title-section mt-3 tabular-nums">{value}</p>
              <p className="text-caption mt-1 text-muted">{detail}</p>
              {max !== undefined && max > 0 && (
                <progress
                  className="mt-4"
                  value={amount}
                  max={max}
                  aria-label={label}
                />
              )}
            </div>
          ))}
        </section>
        <SubmissionReview
          key={problem.id}
          problem={problem}
          questions={getSampleQuestions(problemId)}
          chats={chats}
          commands={commands}
        />
        <div className="mt-5">
          <Note>
            점수, 피드백, 통계와 대화·명령 기록은 예시입니다. 제출한 답변은
            실제로 채점하지 않습니다.
          </Note>
        </div>
      </div>
    </main>
  );
}
