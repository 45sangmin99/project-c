import { expect, test } from 'vitest';
import { getPhonePhase } from '../proctoring/phone/phone-phase';
import { describePhoneWait } from './phone-guide';

/** 신분증을 꺼내 촬영을 멈춘 휴대폰 */
const phone = {
  link: 'connected',
  session: {
    id: '019b5a00-0000-7000-8000-000000000000',
    mode: 'practice',
    startedAt: null,
    endedAt: null,
    serverTime: '2026-12-26T09:00:00.000Z',
  },
  stream: {} as MediaStream,
  isCameraOpening: false,
  isIdCardOut: true,
  isDeskOpen: true,
  isSurroundingsOpen: false,
  isPlacementOpen: true,
  isFinished: false,
  isResumed: true,
  upload: { pendingCount: 0, isComplete: true, isRetrying: false },
} as const;

test('신분증을 꺼낸 채 컴퓨터에서 건너뛰면, 휴대폰의 찍는 화면을 나오는 버튼부터 안내한다', () => {
  const shooting = { ...phone, idCard: 'missing', isIdCardOpen: true } as const;
  expect(getPhonePhase(shooting)).toBe('id-card');

  const guide = describePhoneWait('skipped');

  expect(guide.indexOf('신분증 없이 연습하기')).toBeGreaterThan(-1);
  expect(guide.indexOf('신분증을 치웠습니다')).toBeGreaterThan(
    guide.indexOf('신분증 없이 연습하기'),
  );
});

test('신분증을 올렸으면 휴대폰에 없는 건너뛰기 버튼을 안내하지 않는다', () => {
  const uploaded = {
    ...phone,
    idCard: 'uploaded',
    isIdCardOpen: false,
  } as const;
  // 책상을 찍기 전이면 책상과 함께 치웠다고 누르고, 책상을 마쳤거나 건너뛰었으면 신분증만 치웠다고 누른다.
  expect(getPhonePhase(uploaded)).toBe('desk');
  expect(getPhonePhase({ ...uploaded, isDeskOpen: false })).toBe('id-card-out');

  const guide = describePhoneWait('uploaded');

  expect(guide).toContain('신분증을 치웠습니다');
  expect(guide).toContain('모두 치웠습니다');
  expect(guide).not.toContain('신분증 없이 연습하기');
});
