import { joinClassNames } from '@/lib/class-names';

const QUESTION_MINUTES = 10;

interface TimePlanProps {
  readonly timeLimitMinutes: number;
}

/** 시간을 재는 두 구간은 띠의 길이를 실제 비율로 그린다. */
export function TimePlan({ timeLimitMinutes }: TimePlanProps) {
  const phases = [
    {
      time: '재지 않음',
      name: '응시 준비',
      description: '기록 안내에 동의하고 AI 도구에 로그인합니다.',
      isTimed: false,
    },
    {
      time: `${timeLimitMinutes}분`,
      name: '묻고 만들기',
      description:
        '고객에게 물어 조건을 알아내고, AI 도구로 구현하고 테스트합니다. 시간이 끝나면 그때의 파일로 자동 제출합니다.',
      isTimed: true,
    },
    {
      time: `${QUESTION_MINUTES}분`,
      name: '질문 답하기',
      description: 'AI 없이 5개에 답합니다.',
      isTimed: true,
    },
    {
      time: '재지 않음',
      name: '채점',
      description: '끝나면 리포트가 나옵니다.',
      isTimed: false,
    },
  ];
  return (
    <section
      aria-labelledby="time-plan-title"
      className="border-y border-line bg-(--paper) py-9"
    >
      <div className="container">
        <div className="mb-[22px] flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
          <h2 id="time-plan-title" className="title-section">
            시간은 이렇게 씁니다
          </h2>
          <p className="text-cell">
            묻고 만들 때와 질문에 답할 때만 시간을 잽니다.
          </p>
        </div>
        <ol
          style={{
            '--phases': `148px minmax(0, ${timeLimitMinutes}fr) minmax(88px, ${QUESTION_MINUTES}fr) 132px`,
          }}
          className="grid grid-cols-(--phases) gap-x-1 gap-y-4 max-lg:grid-cols-1"
        >
          {phases.map(({ time, name, description, isTimed }) => (
            <li key={name}>
              <span
                aria-hidden="true"
                className={joinClassNames(
                  'block h-2.5 rounded-small max-lg:hidden',
                  isTimed
                    ? 'bg-(--ginger)'
                    : 'border border-control-border-hover bg-surface',
                )}
              />
              <div className="mt-3.5 pe-2 max-lg:mt-0 max-lg:grid max-lg:grid-cols-[88px_minmax(0,1fr)] max-lg:items-baseline max-lg:gap-3">
                <p className="number-score text-ink tabular-nums">{time}</p>
                <div>
                  <p className="text-cell font-semibold text-ink">{name}</p>
                  <p className="text-caption mt-0.5">{description}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
