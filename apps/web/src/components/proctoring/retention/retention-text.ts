import {
  FILE_RETENTION_DAYS,
  type ProctoringFiles,
} from '@project-c/contracts';
import { countDaysBetween } from '../../company/exam-dates';

const TIME_ZONE = 'Asia/Seoul';
const longDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'long',
  timeZone: TIME_ZONE,
});
/** 스웨덴의 날짜 표기는 YYYY-MM-DD다. */
const isoDate = new Intl.DateTimeFormat('sv-SE', {
  dateStyle: 'short',
  timeZone: TIME_ZONE,
});

const REASONS = {
  expired: `보관 기간 ${FILE_RETENTION_DAYS}일이 지났습니다.`,
  reviewed: '담당자가 검토를 완료했습니다.',
} as const;

/** 예: 2027년 1월 9일 */
export function formatDate(dateTime: string): string {
  return longDate.format(new Date(dateTime));
}

/** 영상과 사진을 언제 폐기하는지, 또는 언제 왜 폐기했는지 */
export function describeFiles(files: ProctoringFiles, now: number): string {
  switch (files.status) {
    case 'kept': {
      const date = formatDate(files.expiresAt);
      const daysLeft = countDaysBetween(
        isoDate.format(now),
        isoDate.format(new Date(files.expiresAt)),
      );
      return daysLeft <= 0
        ? `영상과 사진은 오늘(${date}) 폐기합니다.`
        : `영상과 사진은 ${daysLeft}일 뒤인 ${date}에 폐기합니다.`;
    }
    case 'deleting':
      return `영상과 사진을 폐기하고 있어 볼 수 없습니다. ${REASONS[files.reason]} 남은 파일은 한 시간 안에 다시 지웁니다.`;
    case 'deleted':
      return `영상과 사진은 ${formatDate(files.deletedAt)}에 폐기했습니다. ${REASONS[files.reason]}`;
    default:
      throw new Error(`처리하지 않은 상태: ${files satisfies never}`);
  }
}
