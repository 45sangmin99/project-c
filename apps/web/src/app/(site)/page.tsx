import { IconArrowRight, IconBriefcase } from '@tabler/icons-react';
import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import { HomeIntro } from './_intro/home-intro';
import { CompanyStrip } from './company-strip';
import { HiringSurvey } from './hiring-survey';
import { PracticePreview } from './practice-preview';
import { AssessmentExample } from './assessment-example';
import { WorkspaceDemo } from './workspace-demo';
import './home-motion.css';

const COMPANIES = [
  {
    name: 'CJ올리브영',
    logo: "h-[2.75em] w-[9.35em] bg-[url('/companies/oliveyoung.svg')] bg-contain bg-center",
  },
  {
    name: 'KB국민은행',
    logo: "h-[2.03em] w-[10.54em] bg-[url('/companies/posco-kb.webp')] bg-[length:318.46%_auto] bg-[position:74.65%_50%]",
  },
  {
    name: '포스코DX',
    logo: "h-[2.89em] w-[5.93em] bg-[url('/companies/posco-kb.webp')] bg-[length:390.566%_auto] bg-[position:25%_50%]",
  },
  {
    name: '크래프톤',
    logo: "h-[3em] w-[3.4em] bg-[url('/companies/krafton.svg')] bg-contain bg-center",
  },
  {
    name: 'NTT도코모',
    logo: "h-[2.1em] w-[9.54em] bg-[url('/companies/docomo.png')] bg-contain bg-center",
  },
  {
    name: 'SHIFT',
    logo: "h-[1.72em] w-[8.6em] bg-[url('/companies/shift.png')] bg-contain bg-center",
  },
  {
    name: 'MNTN',
    logo: "h-[2.85em] w-[8.33em] bg-[url('/companies/mntn.svg')] bg-contain bg-center",
  },
  {
    name: 'Box',
    logo: "h-[2.75em] w-[5.05em] bg-[url('/companies/box.svg')] bg-contain bg-center",
  },
];

function CompanyList({ repeat = false }: { readonly repeat?: boolean }) {
  return (
    <ul aria-hidden={repeat} className="home-companies">
      {COMPANIES.map(({ name, logo }) => (
        <li key={name}>
          <span
            aria-hidden="true"
            className="flex h-[3em] items-center justify-center"
          >
            <span className={`block bg-no-repeat ${logo}`} />
          </span>
          <span className="visually-hidden">{name}</span>
        </li>
      ))}
    </ul>
  );
}

function PracticeLink({ children }: { readonly children: string }) {
  return (
    <Link
      href="/problems"
      className="home-start inline-flex min-h-14 items-center justify-center gap-5 rounded-[14px] bg-ink px-8 text-[1.0625rem] font-bold text-on-fill hover:bg-blue-hover active:bg-ink max-md:min-h-13 max-md:px-6"
    >
      {children}
      <Icon icon={IconArrowRight} size={20} />
    </Link>
  );
}

function PracticeIntro() {
  return (
    <section className="border-t border-line" aria-labelledby="practice-title">
      <div className="container py-24 max-lg:py-16 max-md:py-12">
        <div className="mb-10 grid grid-cols-2 items-end gap-x-14 gap-y-4 max-lg:gap-x-8 max-md:mb-6 max-md:grid-cols-1">
          <h2
            id="practice-title"
            className="text-[clamp(1.75rem,3.15vw,2.75rem)] leading-[1.26] font-[770] tracking-[-0.035em] max-[360px]:text-[1.625rem]"
          >
            AI와 함께 일하는 법,
            <br />
            <span className="home-ai">Sphinx</span>에서 연습하세요.
          </h2>
          <p className="max-w-[490px] text-[1.0625rem] leading-[1.7] text-pretty max-md:text-base">
            버스 정류장을 어디에 설치할까요? 교통과에 조건을 묻고, AI에 노선
            파일을 건네 보세요. AI가 놓친 조건을 짚어 주고 후보지 비교표까지
            만들어 보세요.
          </p>
        </div>
        <WorkspaceDemo />
        <div className="mt-20 grid grid-cols-2 items-center gap-x-14 gap-y-8 max-lg:gap-x-8 max-md:mt-12 max-md:grid-cols-1">
          <div className="grid max-w-[465px] gap-7 md:self-end">
            <h2 className="text-[clamp(1.5rem,2.55vw,2.125rem)] font-bold leading-[1.35] tracking-[-0.035em]">
              내 풀이에서 드러난 강점은?
            </h2>
            <div>
              <h3 className="text-[1.1875rem] font-bold max-md:text-[1.0625rem]">
                사용자 피드백으로 다듬는 실무 문제
              </h3>
              <p className="mt-1.5 leading-[1.7] text-pretty">
                먼저 풀어본 사람들의 질문과 피드백을 과제에 반영해요. 이번
                과제에서는 두 버스 노선이 모두 지나는 곳 중 주민들의 평균 도보
                거리가 가장 짧은 곳을 찾아야 해요.
              </p>
            </div>
            <div>
              <h3 className="text-[1.1875rem] font-bold max-md:text-[1.0625rem]">
                풀이 과정을 담은 역량 리포트
              </h3>
              <p className="mt-1.5 leading-[1.7] text-pretty">
                AI는 평균 도보 거리가 120m인 시장 앞을 추천했어요. 203번 버스가
                이곳을 지나지 않는다는 점을 찾아냈다면, 검증이 강점이에요.
              </p>
            </div>
          </div>
          <div className="col-start-2 row-span-2 row-start-1 flex justify-center max-md:col-auto max-md:row-auto">
            <PracticePreview />
          </div>
          <div className="max-md:justify-self-center md:self-start">
            <PracticeLink>실무 문제 둘러보기</PracticeLink>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <main className="assessment-home">
      <HomeIntro />
      <div className="home-hero container grid grid-cols-2 items-center gap-x-12 gap-y-10 max-lg:gap-x-6 max-md:grid-cols-1 max-md:content-center">
        <div className="max-md:text-center">
          <h1 className="text-[clamp(3.25rem,7.1vw,6rem)] leading-[1.1] font-[800] tracking-[-0.04em] max-md:text-[clamp(2.75rem,14.2vw,4rem)]">
            <span className="home-ai">AI</span>, 얼마나
            <br />
            <span className="home-highlight">잘 쓰시나요</span>?
          </h1>
          <p className="mt-8 text-[clamp(1rem,1.42vw,1.1875rem)] leading-[1.7] text-balance max-md:mt-6 max-md:text-[clamp(0.875rem,3.9vw,1.0625rem)]">
            실무 과제로 AI 활용 역량평가를 준비하세요.
            <br />
            풀이 과정을 분석해 6가지 역량을 보여드려요.
          </p>
          <div className="mt-9 flex items-center gap-7 max-md:mt-6 max-md:justify-center max-md:gap-5">
            <PracticeLink>문제 풀기</PracticeLink>
            <Link
              href="/company/interviewer"
              className="inline-flex min-h-12 items-center gap-2 px-1 font-semibold text-body underline-offset-4 hover:text-blue-hover hover:underline"
            >
              <Icon icon={IconBriefcase} size={18} />
              기업용
            </Link>
          </div>
        </div>
        <AssessmentExample />
      </div>
      <CompanyStrip>
        <CompanyList />
        <CompanyList repeat />
      </CompanyStrip>
      <HiringSurvey />
      <PracticeIntro />
    </main>
  );
}
