import type { ReactNode } from 'react';
import { ButtonLink } from '../ui/button';

const NEXT_STEPS = [
  {
    term: '채점이 끝나면',
    description: '알림을 보내 드립니다. 그때부터 리포트를 볼 수 있습니다.',
  },
  { term: '이 창', description: '닫아도 됩니다. 채점은 계속됩니다.' },
  { term: '제출한 것', description: '파일과 답변은 더 바꿀 수 없습니다.' },
];

const SOURCES = [
  { term: '결과물', description: '제출한 코드와 앱' },
  {
    term: '설계, 리소스 활용, 검증, 소통',
    description:
      '제출하기 전의 기록. 고객과 나눈 대화, AI 도구에 보낸 지시와 답변, 실행한 명령, 파일을 고친 내용입니다.',
  },
  { term: '이해도', description: '방금 제출한 답변' },
];

/** 걸리는 시간은 알 수 없으므로 적지 않는다. */
export function GradingNotice() {
  return (
    <div className="grid flex-1 grid-cols-2 max-lg:grid-cols-1">
      <div className="px-10 pt-18 pb-14 max-lg:px-(--page-margin) max-lg:pt-8 max-lg:pb-10">
        <h2
          role="status"
          className="text-[2.375rem] leading-[1.3] font-[750] tracking-[-0.045em] max-md:text-[1.8125rem]"
        >
          답변을 제출했어요. 이제 채점합니다.
        </h2>
        <p className="mt-3.5 mb-[34px] max-w-[540px] text-reading">
          채점은 대기열에서 차례로 합니다. 여기서 기다리지 않아도 됩니다.
        </p>
        <Terms>
          {NEXT_STEPS.map(({ term, description }) => (
            <Term key={term} term={term}>
              {description}
            </Term>
          ))}
        </Terms>
        <div className="mt-7 flex flex-wrap gap-[9px]">
          <ButtonLink href="/activity" variant="primary" size="large">
            내 활동 보기
          </ButtonLink>
          <ButtonLink href="/problems" size="large">
            다른 문제 보기
          </ButtonLink>
        </div>
      </div>
      <section
        aria-labelledby="sources-title"
        className="bg-soft ps-14 pe-10 pt-[78px] pb-14 max-lg:border-t max-lg:border-line max-lg:px-(--page-margin) max-lg:pt-[34px]"
      >
        <div className="max-w-[560px]">
          <h2 id="sources-title" className="title-section">
            무엇을 보고 채점하나요
          </h2>
          <p className="mt-1.5 mb-[22px]">여섯 역량을 따로 채점합니다.</p>
          <Terms>
            {SOURCES.map(({ term, description }) => (
              <Term key={term} term={term}>
                {description}
              </Term>
            ))}
          </Terms>
        </div>
      </section>
    </div>
  );
}

interface TermsProps {
  readonly children: ReactNode;
}

function Terms({ children }: TermsProps) {
  return (
    <dl className="divide-y divide-line border-t border-b border-t-ink border-b-line">
      {children}
    </dl>
  );
}

interface TermProps {
  readonly term: string;
  readonly children: ReactNode;
}

function Term({ term, children }: TermProps) {
  return (
    <div className="grid grid-cols-[148px_minmax(0,1fr)] gap-x-5 py-[18px] max-md:grid-cols-[104px_minmax(0,1fr)] max-md:gap-x-3.5">
      <dt className="label-field text-ink">{term}</dt>
      <dd className="leading-[1.7]">{children}</dd>
    </div>
  );
}
