import type { ExamTools, InviteState } from '@project-c/contracts';

/** 지원자 한 명에게 보낸 응시 링크 */
export interface Invite {
  readonly token: string;
  readonly applicantName: string;
  readonly company: string;
  /** 시험에 관해 물어볼 채용 담당자의 연락처 */
  readonly contact: string;
  readonly examName: string;
  readonly problemId: string;
  readonly timeLimitMinutes: number;
  /** 화면, 웹캠, 휴대폰 카메라를 녹화하는 시험인지 */
  readonly isProctored: boolean;
  readonly tools?: ExamTools;
  /** 시작할 수 있는 첫날과 마지막 날. YYYY-MM-DD */
  readonly startsOn: string;
  readonly endsOn: string;
  /** 기업이 정한 응시 기록의 보관 기간. 감독 영상과 사진은 더 일찍 폐기한다. */
  readonly retentionDays: number;
  readonly state: InviteState;
  /** 마친 날. YYYY-MM-DD. 마치지 않았으면 null이다. */
  readonly finishedOn: string | null;
  /** 이 초대로 응시할 계정. 로그인하지 않았으면 내 초대여도 other로 나온다. */
  readonly owner: 'none' | 'mine' | 'other';
  /** 지금의 안내에 모두 동의했는지. 내 초대가 아니면 false다. */
  readonly hasConsented: boolean;
  /** 동의를 철회해 기록을 지웠는지. 내 초대가 아니면 false다. */
  readonly hasWithdrawn: boolean;
  /** 한국 날짜. YYYY-MM-DD */
  readonly today: string;
}

/** 제출한 뒤 질문에 답하는 시간 */
export const QUESTION_MINUTES = 10;

export type InvitePhase = 'upcoming' | 'open' | 'closed' | 'used' | 'withdrawn';

/** 응시는 한 번뿐이라 끝낸 초대는 다시 쓸 수 없다. 시작하고 끝내지 않은 시험은 마감이 지나도 이어서 본다. */
export function getInvitePhase(invite: Invite): InvitePhase {
  const { today } = invite;
  if (invite.hasWithdrawn) {
    return 'withdrawn';
  }
  if (invite.state === 'in-progress') {
    return 'open';
  }
  if (invite.state !== 'not-started') {
    return 'used';
  }
  // YYYY-MM-DD는 글자 순서가 날짜 순서와 같다.
  if (today < invite.startsOn) {
    return 'upcoming';
  }
  return today > invite.endsOn ? 'closed' : 'open';
}
