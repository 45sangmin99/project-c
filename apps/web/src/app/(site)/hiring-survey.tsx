const SURVEYED = 25;
const EVALUATING = 8;
const CONSIDERING = 3;

function SurveyRow({
  includeConsidering = false,
}: {
  readonly includeConsidering?: boolean;
}) {
  const count = includeConsidering ? EVALUATING + CONSIDERING : EVALUATING;

  return (
    <li>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <p className="text-[1rem] text-body max-md:text-[0.9375rem]">
          {includeConsidering
            ? `도입 검토 중인 ${CONSIDERING}곳을 포함해 총 `
            : '이미 채용 평가에 반영한 기업 '}
          <strong className="text-ink">{count}곳</strong>
        </p>
        <strong className="text-[clamp(1.5rem,2.25vw,2rem)] leading-none tracking-[-0.03em] text-ink tabular-nums">
          {(count / SURVEYED) * 100}
          <span className="text-[0.65em]">%</span>
        </strong>
      </div>
      <svg
        aria-hidden="true"
        className="block w-full"
        viewBox={`0 0 ${20 * SURVEYED - 4} 21`}
      >
        {Array.from({ length: SURVEYED }, (_, index) => {
          const considering = index >= EVALUATING && index < count;
          let fill = 'var(--line)';
          if (index < EVALUATING) fill = 'var(--survey-active)';
          else if (considering) fill = 'var(--gold)';
          return (
            <path
              key={index}
              transform={`translate(${index * 20})`}
              fill={fill}
              stroke={considering ? 'var(--blue-hover)' : undefined}
              strokeWidth={0.85}
              fillRule="evenodd"
              d="M1 21V2Q1 0 3 0H13Q15 0 15 2V21H10V16H6V21ZM4 4h3v3H4zM9 4h3v3H9zM4 10h3v3H4zM9 10h3v3H9z"
            />
          );
        })}
      </svg>
    </li>
  );
}

export function HiringSurvey() {
  return (
    <section className="bg-on-fill" aria-labelledby="survey-title">
      <div className="container">
        <div className="border-t border-line py-16 max-md:py-11">
          <h2
            id="survey-title"
            className="text-balance text-[clamp(1.5rem,2.4vw,2.125rem)] font-bold leading-[1.35] tracking-[-0.035em]"
          >
            AI 활용 역량을 채용 기준으로 삼는 기업이 늘고 있습니다.
          </h2>
          <div className="mt-10 grid grid-cols-2 gap-y-9 max-[920px]:mt-8 max-[920px]:grid-cols-1">
            <figure className="m-0 flex flex-col justify-between gap-6 pr-14 max-lg:pr-8 max-[920px]:pr-0">
              <figcaption>
                <h3 className="text-[1.1875rem] font-bold">
                  AI 활용 역량 평가 도입 현황
                </h3>
                <p className="mt-1 text-balance text-body">
                  국내 전자·자동차·중공업 분야 주요 대기업 {SURVEYED}곳 대상
                </p>
              </figcaption>
              <ul className="grid gap-5">
                <SurveyRow />
                <SurveyRow includeConsidering />
              </ul>
              <p className="text-cell text-muted">
                출처　이데일리 · 2026. 8. 31.
              </p>
            </figure>
            <figure className="m-0 flex flex-col justify-between gap-6 border-l border-line pl-14 max-lg:pl-8 max-[920px]:border-t max-[920px]:border-l-0 max-[920px]:pt-9 max-[920px]:pl-0">
              <figcaption>
                <h3 className="text-[1.1875rem] font-bold">
                  <span className="inline-block">AI 관련 채용공고 수,</span>{' '}
                  <span className="inline-block">전년 동기 대비 198% 증가</span>
                </h3>
                <p className="mt-1 text-balance text-body">
                  AI 활용, 생성형, 프롬프트 또는 AI 도구명을 언급한 공고 수
                </p>
              </figcaption>
              <div className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-5 font-semibold text-body max-md:gap-x-3">
                <span>2025년 1~9월</span>
                <div className="flex h-10 w-[calc(100%/2.98)] items-center justify-end rounded-control bg-soft px-3 text-ink">
                  기준
                </div>
                <span>2026년 1~9월</span>
                <div className="flex h-10 items-center justify-end rounded-control bg-(--peach) px-3 text-[1.125rem] font-bold text-ink">
                  2.98배
                </div>
              </div>
              <p className="text-cell text-muted">
                출처　잡코리아 · 2026. 10. 27.
              </p>
            </figure>
          </div>
        </div>
      </div>
    </section>
  );
}
