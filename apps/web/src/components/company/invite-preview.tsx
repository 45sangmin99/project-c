import type { ReactNode } from 'react';
import { formatPeriod } from './exam-dates';

const QUESTION_MINUTES = 10;

interface InvitePreviewProps {
  readonly name: string;
  /** YYYY-MM-DD. 아직 정하지 않았으면 null이다. */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly timeLimitMinutes: number | null;
  readonly hasFollowUp: boolean;
}

/** 위에서 고른 값을 지원자가 볼 안내에 바로 보여 준다. */
export function InvitePreview({
  name,
  startsOn,
  endsOn,
  timeLimitMinutes,
  hasFollowUp,
}: InvitePreviewProps) {
  return (
    <section aria-labelledby="invite-preview">
      <h2 id="invite-preview" className="title-studio">
        지원자가 링크를 열면 보는 안내
      </h2>
      <p className="mt-[5px] mb-[18px] leading-[1.65]">
        시작하기 전에 아래 내용을 모두 보여 줍니다.
      </p>
      <div className="rounded-panel border border-ink px-7 pt-[26px] pb-7 max-md:px-5">
        <h3 className="title-dialog">{name.trim() || '시험 이름'}</h3>
        <dl className="text-cell mt-3 mb-[18px]">
          <Fact name="응시 기간">
            {startsOn && endsOn
              ? formatPeriod(startsOn, endsOn)
              : '아직 정하지 않음'}
          </Fact>
          {timeLimitMinutes !== null && (
            <Fact name="제한 시간">
              풀이 {timeLimitMinutes}분
              {hasFollowUp && `, 제출 후 질문 ${QUESTION_MINUTES}분`}
            </Fact>
          )}
          <Fact name="AI 도구">Claude Code 또는 Codex</Fact>
        </dl>
        <div className="border-y border-line py-[18px]">
          <strong className="title-part block text-ink">
            AI 도구는 본인 계정과 비용으로 사용합니다
          </strong>
          <p className="mt-[5px] leading-[1.7]">
            Claude Code나 Codex에 로그인할 수 있는 계정이 필요합니다. 응시하는
            동안 쓴 양은 본인 계정의 사용량에 들어갑니다.
          </p>
        </div>
        <ul className="text-chat mt-4 grid gap-1.5">
          <li>이 링크로는 한 번만 응시할 수 있습니다.</li>
          <li>
            고객과 나눈 대화, AI 도구에 입력한 요청, 실행한 명령, 파일 변경을
            기록합니다.
          </li>
          <li>고객은 사람이 아니라 AI입니다.</li>
        </ul>
      </div>
    </section>
  );
}

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="grid grid-cols-[84px_minmax(0,1fr)] gap-3 py-[5px]">
      <dt className="text-muted">{name}</dt>
      <dd className="font-[560] text-ink">{children}</dd>
    </div>
  );
}
