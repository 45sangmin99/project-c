import { FILE_RETENTION_DAYS, isGeneratedExam } from '@project-c/contracts';
import type { ReactNode } from 'react';
import { describeTools } from '../company/assessment/exam-tools';
import { formatMonthDay, getWeekday } from '../company/exam-dates';
import { ExamCalendar } from './exam-calendar';
import { QUESTION_MINUTES, type Invite, type InvitePhase } from './invite';

/** 예: 1월 17일 일요일 */
function formatDay(date: string): string {
  return `${formatMonthDay(date)} ${getWeekday(date)}요일`;
}

interface InviteOverviewProps {
  readonly invite: Invite;
  readonly phase: InvitePhase;
}

/** 누가 보낸 무슨 시험인지와 언제 시작할 수 있는지 */
export function InviteOverview({ invite, phase }: InviteOverviewProps) {
  const { applicantName, company, contact, examName, timeLimitMinutes } =
    invite;
  const generated = isGeneratedExam(invite.problemId);
  const totalMinutes = timeLimitMinutes + (generated ? 0 : QUESTION_MINUTES);
  return (
    <div className="grid grid-cols-1 items-start gap-x-18 gap-y-11 lg:grid-cols-2">
      <div className="min-w-0 wrap-anywhere">
        <h1 className="title-page">{examName}</h1>
        <p className="mt-3.5 text-reading">
          {company}에서 {applicantName} 님에게 보낸 시험입니다.{' '}
          {generated
            ? '주어진 과제를 해결하고, 제출 후 풀이 과정에 대한 질문에 답합니다.'
            : 'AI 도구를 써서 고객의 문제를 해결하고, 만든 결과를 설명합니다.'}{' '}
          시험은 Sphinx에서 진행합니다.
        </p>
        <dl className="mt-7.5 divide-y divide-line-row border-t border-b border-t-ink border-b-line-row">
          <Fact name="보낸 곳">{company}</Fact>
          <Fact name="걸리는 시간">
            {generated ? (
              <span>풀이 {timeLimitMinutes}분, 제출 후 확인 질문 별도</span>
            ) : (
              <>
                최대 {totalMinutes}분. 풀이 {timeLimitMinutes}분, 제출 후 질문{' '}
                {QUESTION_MINUTES}분
              </>
            )}
          </Fact>
          <Fact name="사용할 AI 도구">
            {invite.tools
              ? describeTools(invite.tools)
              : generated
                ? '평가 화면 내 AI 대화'
                : '본인 계정의 Claude Code 또는 Codex'}
          </Fact>
          <Fact name="응시 횟수">한 번</Fact>
          <Fact name="문의">{contact}</Fact>
        </dl>
      </div>
      <Schedule invite={invite} phase={phase} totalMinutes={totalMinutes} />
    </div>
  );
}

interface FactProps {
  readonly name: string;
  readonly children: ReactNode;
}

function Fact({ name, children }: FactProps) {
  return (
    <div className="grid grid-cols-[var(--space-96)_minmax(0,1fr)] gap-4 py-3.5">
      <dt className="text-muted">{name}</dt>
      <dd className="font-medium text-ink">{children}</dd>
    </div>
  );
}

interface ScheduleProps extends InviteOverviewProps {
  readonly totalMinutes: number;
}

function Schedule({ invite, phase, totalMinutes }: ScheduleProps) {
  const { startsOn, endsOn, company, finishedOn, isProctored, retentionDays } =
    invite;
  switch (phase) {
    case 'open':
      if (isGeneratedExam(invite.problemId) && invite.state === 'in-progress') {
        return (
          <ScheduleSection
            title="응시 중입니다"
            calendar={<InviteCalendar invite={invite} isActive />}
          >
            <Lead>작업이 저장되었습니다.</Lead> 같은 계정으로 이어서 응시해
            주세요. 창을 닫아도 시간은 계속 흐릅니다.
          </ScheduleSection>
        );
      }
      return (
        <ScheduleSection
          title={
            <>
              {formatDay(endsOn)}까지,
              <br />
              {totalMinutes}분을 이어서 쓸 수 있는 날에 시작하세요
            </>
          }
          calendar={<InviteCalendar invite={invite} isActive />}
        >
          <Lead>아직 시작하지 않았습니다.</Lead> 지금 하지 않으려면 창을
          닫으세요. 날짜를 예약할 필요 없이, 응시할 날에 같은 링크를 다시 열면
          됩니다. 로그인 같은 준비에 쓸 시간은 {totalMinutes}분과 따로 남겨
          두세요.
        </ScheduleSection>
      );
    case 'upcoming':
      return (
        <ScheduleSection
          title={
            <>
              {formatDay(startsOn)}부터
              <br />
              시작할 수 있습니다
            </>
          }
          calendar={<InviteCalendar invite={invite} isActive />}
        >
          <Lead>아직 응시 기간이 아닙니다.</Lead> 날짜를 예약할 필요 없이, 기간
          안에 같은 링크를 다시 열면 됩니다. {totalMinutes}분을 이어서 쓸 수
          있는 날을 고르세요.
        </ScheduleSection>
      );
    case 'closed':
      return (
        <ScheduleSection
          title="응시 기간이 끝났습니다"
          calendar={<InviteCalendar invite={invite} isActive={false} />}
        >
          <Lead>{formatDay(endsOn)}에 마감했습니다.</Lead> 이 링크로는 시험을
          시작할 수 없습니다. 궁금한 점은 {company}의 채용 담당자에게
          문의하세요.
        </ScheduleSection>
      );
    case 'used':
      return (
        <ScheduleSection
          title={
            finishedOn
              ? `${formatMonthDay(finishedOn)}에 시험을 마쳤습니다`
              : '이미 시작한 시험입니다'
          }
        >
          <Lead>응시는 한 번만 할 수 있습니다.</Lead> 이 링크로 시험을 다시
          시작할 수 없습니다.{' '}
          {isProctored &&
            `감독 영상과 사진은 시작한 때부터 ${FILE_RETENTION_DAYS}일이 지나거나 담당자가 검토를 마치면 폐기합니다. `}
          {isProctored ? '그 밖의 응시 기록' : '응시 기록'}은 {retentionDays}일
          동안 보관한 뒤 삭제합니다. 결과와 다음 절차는 {company}의 채용
          담당자에게 문의하세요.
        </ScheduleSection>
      );
    case 'withdrawn':
      return (
        <ScheduleSection title="동의를 철회한 시험입니다">
          <Lead>이 시험의 기록은 더 볼 수 없습니다.</Lead> 영상과 사진 파일은
          보통 한 시간 안에 지웁니다. 동의하고 철회한 시각은 증명할 수 있도록
          남깁니다. 다시 응시하려면 {company}의 채용 담당자에게 문의하세요.
        </ScheduleSection>
      );
    default:
      throw new Error(`처리하지 않은 초대 상태: ${phase satisfies never}`);
  }
}

interface ScheduleSectionProps {
  readonly title: ReactNode;
  readonly calendar?: ReactNode;
  readonly children: ReactNode;
}

function ScheduleSection({ title, calendar, children }: ScheduleSectionProps) {
  return (
    <section aria-labelledby="schedule-title">
      <h2 id="schedule-title" className="title-list">
        {title}
      </h2>
      {calendar}
      <p className="mt-4 leading-[1.7]">{children}</p>
    </section>
  );
}

interface InviteCalendarProps {
  readonly invite: Invite;
  readonly isActive: boolean;
}

function InviteCalendar({ invite, isActive }: InviteCalendarProps) {
  const { startsOn, endsOn } = invite;
  return (
    <ExamCalendar
      startsOn={startsOn}
      endsOn={endsOn}
      isActive={isActive}
      label={`응시 기간은 ${formatDay(startsOn)}부터 ${formatDay(endsOn)}까지`}
    />
  );
}

interface LeadProps {
  readonly children: ReactNode;
}

function Lead({ children }: LeadProps) {
  return <strong className="font-[670] text-ink">{children}</strong>;
}
