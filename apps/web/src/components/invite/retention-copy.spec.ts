import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { getInvitePhase, type Invite } from './invite';
import { InviteConsent } from './invite-consent';
import { InviteOverview } from './invite-overview';
import { RecordingNotice } from './recording-notice';

vi.mock('next/navigation', () => ({ useRouter: () => ({}) }));
// 이 테스트는 @/로 시작하는 주소를 읽지 못한다.
vi.mock('../ui/button', () => ({ Button: 'button' }));
vi.mock('../ui/icon', () => ({ Icon: () => null }));
vi.mock('../ui/layout', () => ({ ActionRow: 'div' }));
vi.mock('./exam-calendar', () => ({ ExamCalendar: () => null }));

/** 태그를 빼고 화면에 보이는 글만 남긴다. */
const readText = (html: string) => html.replace(/<[^>]+>/g, '');

const renderNotice = (isProctored: boolean, hasConsentForm = true) =>
  readText(
    renderToStaticMarkup(
      createElement(RecordingNotice, {
        company: '회사',
        contact: 'hr@example.com',
        retentionDays: 60,
        isProctored,
        hasConsentForm,
        children: createElement(InviteConsent, {
          inviteToken: 'token',
          company: '회사',
          contact: 'hr@example.com',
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

  expect(text.match(FILES)).toHaveLength(1);
  // 응시 기록만 기업이 정한 기간 동안 둔다. 얼굴을 비교한 결과도 영상과 함께 지운다.
  expect(text.match(/최대 14일 보관/g)).toHaveLength(4);
  expect(text).toContain('얼굴 특징은 저장 안 함, 비교 결과만 최대 14일');
  expect(text.match(/60일 보관/g)).toHaveLength(1);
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
    hasWithdrawn: false,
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

test('동의하기 전에 녹음되는 것, 쓰는 목적, 거부할 권리, 철회하는 방법을 알린다', () => {
  const text = renderNotice(true);

  expect(text).toContain('다른 사람의 목소리도 녹음됩니다');
  expect(text).toContain('혼자 있는 방에서 응시해 주세요');
  expect(text).toContain('부정행위 확인용');
  expect(text).toContain('동의하지 않을 수 있지만');
  expect(text).toContain('내용을 열어 본 다음 동의할 수 있습니다');
  expect(text).toContain('언제든 철회하고 지울 수 있습니다');
  expect(renderNotice(false)).not.toContain('목소리');
});

test('얼굴 비교는 민감정보라고 밝히고 사진 수집과 따로 동의받는다', () => {
  const countBoxes = (isProctored: boolean) =>
    renderNotice(isProctored).match(/ 동의(?=역량|부정|본인)/g)?.length;

  expect(renderNotice(true)).toContain('민감정보인 얼굴 특징의 자동 비교 동의');
  expect(countBoxes(true)).toBe(5);
  expect(countBoxes(false)).toBe(1);
});

test('동의 항목이 없는 화면에서는 항목마다 무엇을 기록하는지 안내에서 펼쳐 본다', () => {
  const text = renderNotice(true, false);

  expect(renderNotice(true)).not.toContain('무엇을 기록하나요');
  expect(text).toContain('무엇을 기록하나요');
  for (const detail of [
    '실행한 명령',
    '컴퓨터의 마이크로 녹음합니다',
    '주민등록번호 뒷부분',
    '얼굴의 특징은 저장하거나 기기 밖으로 보내지 않고',
    '방을 둘러본 15초 영상',
  ]) {
    expect(text).toContain(detail);
  }
  expect(renderNotice(false, false)).toContain('감독하지 않습니다');
});

test('철회한 초대는 기간이나 상태와 관계없이 다시 열리지 않는다', () => {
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
    state: 'in-progress',
    finishedOn: null,
    owner: 'mine',
    hasConsented: true,
    hasWithdrawn: false,
    today: '2027-01-12',
  };

  expect(getInvitePhase(invite)).toBe('open');
  expect(getInvitePhase({ ...invite, hasWithdrawn: true })).toBe('withdrawn');
});
