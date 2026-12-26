import type { Invite } from '@/components/invite/invite';
import { sampleExams } from './sample-exams';

// 화면을 잡기 위한 예시 값이다. 초대 API가 생기면 이 파일을 지운다.
// 토큰은 시험과 지원자의 id를 이은 값이다. 실제 토큰은 짐작할 수 없는 값이어야 한다.

/** 시험을 만들고 아직 시작일이 되지 않은 초대는 시험 예시에 없어 날짜만 바꿔 만든다. */
const UPCOMING_TOKEN = 'upcoming';

const sampleInvites: readonly Invite[] = sampleExams.flatMap((exam) => {
  const { startsOn, endsOn } = exam;
  if (startsOn === null || endsOn === null) {
    return [];
  }
  return exam.applicants.map((applicant) => ({
    token: `${exam.id}-${applicant.id}`,
    applicantName: applicant.name,
    company: '[기업 이름]',
    contact: '[채용 담당자 연락처]',
    examName: exam.name,
    problemId: exam.problemId,
    timeLimitMinutes: exam.timeLimitMinutes,
    isProctored: exam.isProctored,
    startsOn,
    endsOn,
    retentionDays: 90,
    state: applicant.state,
    finishedOn: applicant.finishedOn,
  }));
});

export function findSampleInvite(token: string): Invite | undefined {
  if (token === UPCOMING_TOKEN) {
    const invite = findSampleInvite('1-c');
    return (
      invite && {
        ...invite,
        token,
        startsOn: '2027-01-18',
        endsOn: '2027-01-31',
      }
    );
  }
  return sampleInvites.find((invite) => invite.token === token);
}
