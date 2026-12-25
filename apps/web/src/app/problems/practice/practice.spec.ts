import { REQUEST, REVISION } from '../1024/review/prompts';
import { respondToRequest } from '../1024/scenario';
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TASKS, TRACKS, pathFor } from '../catalog';
import { getAccounts, RESOURCES } from '../1024/scenario';
import { readDraft, statusFor, writeDraft } from '../progress';
import { analyze } from './analyze';

const resources = RESOURCES.map((item) => ({
  ...item,
  content: readFileSync(
    new URL('../../../../public/game-ops/' + item.file, import.meta.url),
    'utf8',
  ),
}));
const scenario = { resources, accounts: getAccounts(resources), template: '' };

describe('문제 탐색과 유형별 연습', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('전형별로 연습할 문제가 있고 문제별 주소가 고유하다', () => {
    expect(new Set(TASKS.map(pathFor)).size).toBe(TASKS.length);
    for (const track of TRACKS)
      expect(TASKS.some((task) => task.companies.includes(track.id))).toBe(
        true,
      );
  });
  it('신고와 거래를 비교하면 각 지표로 정렬한다', () => {
    expect(
      analyze('신고 비교', scenario)
        .split('\n')
        .slice(0, 2)
        .map((line) => line.split(' ')[0]),
    ).toEqual(['루나', '여울']);
    expect(
      analyze('거래 비교', scenario)
        .split('\n')
        .slice(0, 2)
        .map((line) => line.split(' ')[0]),
    ).toEqual(['모래', '푸른달']);
    expect(analyze('루나 사냥', scenario)).toContain('공식 자동 1180분');
  });
  it('자료가 없는 지표는 보여주지 않는다', () => {
    expect(
      analyze('신고 비교', {
        ...scenario,
        resources: resources.filter((r) => r.file === 'reports.csv'),
      }),
    ).not.toContain('송금자');
  });
  it('풀이 진행과 제출 상태를 문제별로 저장한다', () => {
    const data = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k),
      setItem: (k: string, v: string) => data.set(k, v),
    });
    expect(statusFor('audit')).toBe('미응시');
    const draft = { ...readDraft('audit'), answer: '검증할 내용' };
    writeDraft('audit', draft);
    expect(statusFor('audit')).toBe('진행 중');
    expect(statusFor('priority')).toBe('미응시');
    writeDraft('audit', { ...draft, submitted: true });
    expect(statusFor('audit')).toBe('완료');
    expect(readDraft('audit').answer).toBe(draft.answer);
  });
});

it('시연에 나온 두 요청으로 실행 화면을 다시 만들 수 있다', () => {
  const app = {
    ...scenario,
    template: readFileSync(
      new URL('../1024/investigation.html', import.meta.url),
      'utf8',
    ),
  };
  const first = respondToRequest({
    question: REQUEST,
    scenario: app,
    source: '',
  });
  expect(first.source).toContain('"sort":"reports"');
  const next = respondToRequest({
    question: REVISION,
    scenario: app,
    source: first.source ?? '',
  });
  expect(next.source).toContain(
    '{"sort":"senders","unique":true,"manual":true}',
  );
});
