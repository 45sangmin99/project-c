import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import type { Invite } from './invite';
import { InviteConsent } from './invite-consent';
import { InviteOverview } from './invite-overview';
import { RecordingNotice } from './recording-notice';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('../ui/button', () => ({ Button: 'button' }));
vi.mock('../ui/icon', () => ({ Icon: () => null }));
vi.mock('./exam-calendar', () => ({ ExamCalendar: () => null }));

/** 태그를 빼고 화면에 보이는 글만 남긴다. */
const readText = (html: string) => html.replace(/<[^>]+>/g, '');

const renderNotice = (isProctored: boolean) =>
  readText(
    renderToStaticMarkup(
      createElement(RecordingNotice, {
        company: '회사',
        retentionDays: 60,
        isProctored,
        children: createElement(InviteConsent, {
          inviteToken: 'token',
          isProctored,
          retentionDays: 60,
          prepareHref: '/prepare',
        }),
      }),
    ),
  );

const FILES = /14일이 지나거나 (그 전에 )?담당자가 검토를 마치면 폐기합니다/g;

test('감독하는 시험은 영상과 사진의 보관 기간을 그 밖의 기록과 나눠 알리고 동의를 받는다', () => {
  const text = renderNotice(true);

  // 안내에 한 번, 녹화와 사진과 책상의 동의에 한 번씩 적는다.
  expect(text.match(FILES)).toHaveLength(4);
  expect(text).toContain('그 밖의 기록은 60일 동안 보관한 뒤 삭제합니다');
  expect(text).toContain('이 기간은 회사에서 정했습니다');
});

test('감독하지 않는 시험에는 영상과 사진의 보관 기간을 적지 않는다', () => {
  const text = renderNotice(false);

  expect(text).not.toContain('14일');
  expect(text).toContain('60일 동안 보관한 뒤 삭제합니다');
});

test('시험을 마친 초대에도 같은 기간을 적는다', () => {
  const invite: Invite = {
    token: '1-c',
    applicantName: '지원자',
    company: '회사',
    contact: '연락처',
    examName: '시험',
    problemId: '1003',
    timeLimitMinutes: 60,
    isProctored: true,
    startsOn: '2027-01-04',
    endsOn: '2027-01-17',
    retentionDays: 60,
    state: 'completed',
    finishedOn: '2027-01-05',
    owner: 'mine',
    hasConsented: true,
    today: '2027-01-12',
  };
  const render = (isProctored: boolean) =>
    readText(
      renderToStaticMarkup(
        createElement(InviteOverview, {
          invite: { ...invite, isProctored },
          phase: 'used',
        }),
      ),
    );

  expect(render(true).match(FILES)).toHaveLength(1);
  expect(render(true)).toContain('그 밖의 응시 기록은 60일 동안');
  expect(render(false)).not.toContain('14일');
});
