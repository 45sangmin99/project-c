import type { ReactNode } from 'react';
import { joinClassNames } from '@/lib/class-names';
import { QUESTION_MINUTES } from './invite';

interface ExamFlowProps {
  readonly timeLimitMinutes: number;
  readonly isProctored: boolean;
}

/** 되돌릴 수 있는 준비와 멈출 수 없는 응시를 ‘시작하기’를 경계로 나눈다. */
export function ExamFlow({ timeLimitMinutes, isProctored }: ExamFlowProps) {
  const tasks = [
    '고객이 보낸 짧은 의뢰를 읽습니다.',
    '자세한 조건은 고객에게 채팅으로 묻습니다. 고객은 사람이 아니라 AI입니다.',
    '본인의 Claude Code나 Codex로 만듭니다.',
    `제출합니다. 제출한 뒤에는 파일을 바꿀 수 없고, ${timeLimitMinutes}분이 끝나면 그때의 파일이 자동으로 제출됩니다.`,
  ];
  return (
    <section aria-labelledby="flow-title" className="mt-18">
      <h2 id="flow-title" className="title-page">
        시간은 ‘시작하기’를 누른 때부터 흐릅니다
      </h2>
      <p className="mt-[5px] leading-[1.7]">
        ‘시작하기’는 이 화면에 없습니다. 다음 화면에서 준비를 모두 마쳐야 누를
        수 있습니다.
      </p>
      <div className="mt-[18px] grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] grid-rows-[auto_auto] max-lg:grid-cols-1 max-lg:grid-rows-none">
        <Zone
          title="시작하기 전: 언제든 나갈 수 있습니다"
          description="시간을 재지 않습니다. 창을 닫아도 링크는 그대로입니다."
          className="pt-7 pe-8 pb-[30px] max-lg:pe-0"
          stepsClassName="grid-cols-2"
        >
          <Step when="지금" title="안내와 동의" isCurrent>
            <p className="mt-[5px] leading-[1.7]">이 화면입니다.</p>
          </Step>
          <Step when="다음 화면" title="응시 준비">
            <p className="mt-[5px] leading-[1.7]">
              {isProctored
                ? '화면 공유와 웹캠, 휴대폰을 연결하고 얼굴 사진과 신분증을 찍습니다. 책상을 치워 찍고, 휴대폰을 옆에 세웁니다.'
                : '작업 공간을 준비합니다.'}{' '}
              준비에 걸린 시간은 제한 시간에 넣지 않습니다.
            </p>
          </Step>
        </Zone>
        <Zone
          title="시작한 뒤: 멈추거나 되돌릴 수 없습니다"
          description="이 링크를 다시 쓸 수 없습니다. 중간에 저장하고 나갈 수 없으며, 창을 닫거나 새로고침해도 시간은 계속 흐릅니다."
          className="rounded-panel bg-soft px-8 pt-7 pb-[30px] max-md:px-[18px] max-md:pt-6 max-md:pb-[26px]"
          stepsClassName="grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"
        >
          <Step when={`${timeLimitMinutes}분`} title="문제 풀이" isTimed>
            <ol className="mt-2 grid gap-[7px] leading-[1.6]">
              {tasks.map((task, index) => (
                <li
                  key={task}
                  className="grid grid-cols-[20px_minmax(0,1fr)] gap-1"
                >
                  <span className="font-[670] text-ink tabular-nums">
                    {index + 1}
                  </span>
                  {task}
                </li>
              ))}
            </ol>
          </Step>
          <Step when={`${QUESTION_MINUTES}분`} title="제출 후 질문" isTimed>
            <p className="mt-[5px] leading-[1.7]">
              AI 도구 없이 질문 5개에 글로 답합니다. 코드와 대화는 보지 않고
              답합니다.
            </p>
          </Step>
        </Zone>
      </div>
    </section>
  );
}

interface ZoneProps {
  readonly title: string;
  readonly description: string;
  readonly className: string;
  readonly stepsClassName: string;
  readonly children: ReactNode;
}

/** 두 구역의 제목 높이가 달라도 단계가 같은 높이에서 시작하도록 행을 함께 쓴다. */
function Zone({
  title,
  description,
  className,
  stepsClassName,
  children,
}: ZoneProps) {
  return (
    <section
      className={joinClassNames(
        'row-span-2 grid grid-rows-subgrid max-lg:row-auto max-lg:grid-rows-[auto]',
        className,
      )}
    >
      <div>
        <h3 className="title-dialog">{title}</h3>
        <p className="mt-[5px] leading-[1.7]">{description}</p>
      </div>
      <ol
        className={joinClassNames(
          'mt-6 grid gap-x-6 gap-y-[26px] max-md:grid-cols-1',
          stepsClassName,
        )}
      >
        {children}
      </ol>
    </section>
  );
}

interface StepProps {
  readonly when: string;
  readonly title: string;
  /** 지금 보고 있는 단계 */
  readonly isCurrent?: boolean;
  /** 시간을 재는 단계는 실선, 재지 않는 단계는 점선으로 나타낸다. */
  readonly isTimed?: boolean;
  readonly children: ReactNode;
}

function Step({
  when,
  title,
  isCurrent = false,
  isTimed = false,
  children,
}: StepProps) {
  return (
    <li
      aria-current={isCurrent ? 'step' : undefined}
      className={joinClassNames(
        'min-w-0 border-0 border-t-4 pt-4',
        isTimed
          ? 'border-solid border-ink'
          : 'border-dotted border-control-border-hover',
      )}
    >
      <strong
        className={joinClassNames(
          'block text-[2rem] leading-[1.25] font-[750] tracking-[-0.045em] tabular-nums max-md:text-[1.75rem]',
          isCurrent ? 'text-blue-hover' : 'text-ink',
        )}
      >
        {when}
      </strong>
      <h4 className="title-sub m-0 mt-1.5 text-ink">{title}</h4>
      {children}
    </li>
  );
}
