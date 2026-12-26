import {
  IconClipboardCheck,
  IconClock,
  IconTerminal2,
} from '@tabler/icons-react';
import { BUS_EXAMPLE as example } from './bus-example';
import { ResultRadar } from '@/components/report/result-radar';
import { Icon } from '@/components/ui/icon';

export function PracticePreview() {
  return (
    <section className="home-preview w-full min-w-0 max-w-[528px] justify-self-end max-md:justify-self-center">
      <div className="home-window overflow-hidden rounded-[16px] bg-on-fill text-ink">
        <div className="flex items-center justify-between gap-1 bg-soft px-[1.4em] py-[0.95em]">
          <h2 className="flex items-center gap-2 text-[1.07em] font-bold">
            <Icon icon={IconClipboardCheck} size={19} /> AI 활용 모의평가
          </h2>
          <span className="flex items-center gap-1 text-[0.93em] text-muted">
            <Icon icon={IconClock} size={16} /> 제한 시간 90분
          </span>
        </div>
        <div className="px-[1.6em] py-[1.25em]">
          <h3 className="text-[1.45em] font-bold tracking-[-0.035em]">
            {example.title}
          </h3>
          <p className="my-3 text-pretty">{example.requirement}</p>
          <p className="mb-1 flex items-center gap-2 font-bold text-blue-hover">
            <Icon icon={IconTerminal2} size={17} /> 내가 AI에 보낸 요청
          </p>
          <p className="text-[1.06em] text-pretty">{example.request}</p>
        </div>
        <div className="home-radar grid grid-cols-[52%_1fr] items-center gap-2 bg-surface py-3 pr-3 pl-1">
          <ResultRadar scores={example.scores} />
          <div className="text-sm text-body">
            <h3 className="mb-2 text-[0.8125rem] text-muted">
              역량별 평가 예시
            </h3>
            <dl className="home-takeaways grid gap-3">
              {example.feedback.map(({ skill, title }) => (
                <div key={skill}>
                  <dt className="mb-1 text-base font-bold text-ink">
                    {skill}{' '}
                    <span className="text-blue-hover">
                      {example.scores[skill]}점
                    </span>
                  </dt>
                  <dd className="text-pretty">{title}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
