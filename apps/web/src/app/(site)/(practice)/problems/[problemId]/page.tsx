import { SiteAssistant } from '@/components/assistant/site-assistant';
import { SiteFooter } from '@/components/site-footer';
import styles from '@/components/problems/practice-detail.module.css';
import { currentUser } from '@/lib/server/identity';
import { assignedCases, exampleLink } from '@/lib/server/replays/assigned';
import { PracticeDetail } from '@/components/problems/practice-detail';
import { usesWorkspace } from '@/lib/server/practice-environment';
import {
  IconFileCode,
  IconFileText,
  IconListCheck,
  IconPlayerPlay,
} from '@tabler/icons-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getProblem } from '@/lib/practice-catalog';
import { isProctoringEnabled } from '@/lib/proctoring-enabled';
import { AttemptConditions } from '@/components/problems/attempt-conditions';
import type { ProblemDetails } from '@/components/problems/problem';
import { TimePlan } from '@/components/problems/time-plan';
import { Avatar } from '@/components/ui/avatar';
import { Icon } from '@/components/ui/icon';
import { BackLink, MetaLine } from '@/components/ui/layout';

const CLIENT_RULES = [
  '고객은 물어본 것에만 답합니다. 어떤 부분이 궁금한지 정해서 물어 주세요.',
  '고객은 개발자가 아닙니다. 코드나 기술 방식은 답하지 않습니다.',
  '고객이 모르는 것은 지어내지 않고 “그건 확인해 봐야 해요”라고 답합니다.',
];

const DELIVERABLES = [
  {
    icon: IconFileCode,
    name: '소스코드',
    description: '작업 공간에서 만든 코드',
  },
  {
    icon: IconPlayerPlay,
    name: '실행 가능한 앱',
    description: '고객이 바로 써 볼 수 있는 상태',
  },
  {
    icon: IconListCheck,
    name: '테스트 코드',
    description: '동작을 어떻게 확인했는지',
  },
  {
    icon: IconFileText,
    name: '관련 문서',
    description: '실행 방법과 정한 기준',
  },
];

type ProblemPageProps = PageProps<'/problems/[problemId]'>;

export async function generateMetadata({
  params,
}: ProblemPageProps): Promise<Metadata> {
  const { problemId } = await params;
  const problem = await getProblem(problemId);
  return problem ? { title: problem.title } : {};
}

export default async function ProblemPage({ params }: ProblemPageProps) {
  const { problemId } = await params;
  const problem = await getProblem(problemId);
  if (!problem) {
    notFound();
  }
  const workspace = await usesWorkspace(
    problem.id,
    problem.practice?.publication,
  );
  const canProctor = isProctoringEnabled();
  const user = await currentUser();
  if (problem.practice) {
    const example =
      user &&
      assignedCases(user.id).find((item) => item.problemId === problem.id);
    return (
      <Detail hasAgent={Boolean(user)} className={styles.page}>
        <PracticeDetail
          isMember={!!user}
          example={example ? exampleLink(example) : undefined}
          id={problem.id}
          practice={problem.practice}
          workspace={workspace}
          canProctor={canProctor}
        />
      </Detail>
    );
  }
  return (
    <Detail hasAgent={Boolean(user)} className="sphinx-page pt-9 max-md:pt-6">
      <div className="container">
        <BackLink href="/problems">문제 목록</BackLink>
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_356px] items-start gap-x-14 gap-y-6 max-lg:grid-cols-1 @max-[810px]:grid-cols-1">
          <ProblemRequest problem={problem} />
          <AttemptConditions
            problem={problem}
            workspace={workspace}
            canProctor={canProctor}
          />
        </div>
      </div>
      <div className="mt-12 max-md:mt-8">
        <TimePlan timeLimitMinutes={problem.timeLimitMinutes} />
      </div>
      <div className="container divide-y divide-line pt-3.5 pb-11">
        <Guide title="고객에게 묻기">
          <p className="title-studio text-ink">
            자세한 조건은 적혀 있지 않습니다. 만드는 데 필요한 것은 응시 중에
            고객에게 물어 알아냅니다.
          </p>
          <ul className="text-reading mt-4 grid gap-2">
            {CLIENT_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Guide>
        <Guide title="받은 자료">
          <ul className="grid gap-5">
            {problem.materials.map(({ path, description }) => (
              <li key={path}>
                <p className="flex items-center gap-[9px] font-mono font-medium tracking-normal text-ink">
                  <Icon icon={IconFileText} size={19} className="text-blue" />
                  {path}
                </p>
                <p className="text-reading mt-1.5">
                  {description} 작업 공간에 넣어 두며, 시작하면 열어 볼 수
                  있습니다.
                </p>
              </li>
            ))}
          </ul>
        </Guide>
        <Guide title="제출할 것">
          <ul className="grid grid-cols-2 gap-x-8 gap-y-[18px] max-md:grid-cols-1">
            {DELIVERABLES.map(({ icon, name, description }) => (
              <li key={name} className="flex gap-[11px]">
                <Icon icon={icon} size={19} className="mt-0.5 text-blue" />
                <div>
                  <strong className="block font-semibold text-ink">
                    {name}
                  </strong>
                  <span className="text-cell">{description}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-reading mt-5">
            제출하기 전에 파일 목록을 확인합니다. 제출한 뒤에는 파일을 바꿀 수
            없습니다.
          </p>
        </Guide>
        <Guide title="결과">
          <p className="text-reading">
            설계, 결과물, 리소스 활용, 이해도, 검증, 소통을 각각 100점 만점으로
            보여 줍니다. 점수마다 근거가 된 기록을 함께 볼 수 있습니다.
          </p>
        </Guide>
      </div>
    </Detail>
  );
}

function Detail({
  children,
  className,
  hasAgent,
}: {
  readonly children: ReactNode;
  readonly className: string;
  readonly hasAgent: boolean;
}) {
  if (hasAgent) {
    return (
      <div className={`personal-page ${className} ${styles.panel}`}>
        {children}
      </div>
    );
  }
  return (
    <>
      <main className={`personal-page ${className}`}>{children}</main>
      <SiteAssistant />
      <SiteFooter />
    </>
  );
}

function splitSentences(text: string): readonly string[] {
  return text.split(/(?<=[.?!])\s+/);
}

interface ProblemRequestProps {
  readonly problem: ProblemDetails;
}

function ProblemRequest({ problem }: ProblemRequestProps) {
  const { averageScore } = problem;
  return (
    <div>
      <h1 className="sphinx-title">{problem.title}</h1>
      <div className="mt-3">
        <MetaLine>
          <span>{problem.difficulty}</span>
          <span>{problem.job}</span>
          <span>
            {averageScore === null ? '평균 없음' : `평균 ${averageScore}점`}
          </span>
        </MetaLine>
      </div>
      <figure className="m-0 mt-8 rounded-panel bg-(--sand) p-8 max-md:mt-6 max-md:p-5">
        <blockquote className="text-[1.625rem] leading-[1.5] font-bold tracking-[-0.035em] text-pretty text-ink max-md:text-[1.25rem]">
          {splitSentences(`“${problem.request}”`).map((sentence) => (
            <span key={sentence} className="block">
              {sentence}
            </span>
          ))}
        </blockquote>
        <figcaption className="mt-7 flex items-center gap-3 [--avatar-bg:var(--peach)]">
          <Avatar name={problem.client} size={38} />
          <span>
            <strong className="block font-semibold text-ink">
              {problem.client}
            </strong>
            <span className="text-cell">추가 조건은 직접 물어보세요</span>
          </span>
        </figcaption>
      </figure>
    </div>
  );
}

interface GuideProps {
  readonly title: string;
  readonly children: ReactNode;
}

function Guide({ title, children }: GuideProps) {
  return (
    <section className="grid grid-cols-[260px_minmax(0,1fr)] gap-x-10 gap-y-3.5 pt-[38px] pb-10 max-lg:grid-cols-1 @max-[810px]:grid-cols-1">
      <h2 className="title-dialog">{title}</h2>
      <div className="max-w-[720px]">{children}</div>
    </section>
  );
}
