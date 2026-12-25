import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { TASKS, pathFor } from '../catalog';
import { statusFor } from '../progress';
import {
  CHANGE_FILE,
  INITIAL_FILES,
  LIMIT,
  UPDATE_AT,
  getQuestions,
  isReleased,
  replyTo,
  sessionSchema,
} from './scenario';

describe('쇼핑몰 배송 지연 대응 도구', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('문제 목록에서 쇼핑몰 실전으로 이동하고 기록을 따로 관리한다', () => {
    const task = TASKS.find((t) => t.id === '1025');
    if (!task) {
      throw new Error('1025번이 목록에 없습니다.');
    }
    expect(pathFor(task)).toBe('/problems/1025');
    const work = sessionSchema.parse({});
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(work) });
    expect(statusFor('1025')).toBe('미응시');
    work.updated = true;
    expect(statusFor('1025')).toBe('진행 중');
    work.phase = 'done';
    expect(statusFor('1025')).toBe('완료');
  });
  it('업무와 실제 사례를 순차적으로 묻고 추가 질문을 할 수 있다', () => {
    const first = replyTo('평소에는 이 업무를 어떻게 처리하세요?', '', false);
    expect(first).toContain('검수표');
    const second = replyTo('어디서 시간이 가장 오래 걸리나요?', first, false);
    expect(second).toContain('니트');
    expect(replyTo('왜요?', second, false)).toContain('상담');
  });
  it.each([
    ['수량이 부족한 옵션은 누구에게 먼저 보내나요?', '결제 완료'],
    ['주문한 시간이 기준인가요?', '결제 완료'],
    ['재고 있는 상품은 전부 먼저 보내면 안 되나요?', '합배송'],
    ['고객이 먼저 보내달라고 요청만 한 경우도요?', '확인'],
    ['지난번에는 왜 잘못된 문자가 발송됐나요?', '오전'],
    ['배송 지연 문자를 여러 번 받는 고객도 있나요?', '지난주'],
    ['물류센터에는 어떻게 보내면 되나요?', '주문상품번호'],
    ['물류센터 마감은 몇 시인가요?', '3시'],
  ])('담당자에게 묻기 %s', (question, keyword) => {
    expect(replyTo(question, '', false)).toContain(keyword);
  });
  it('첫 명단을 만들거나 80분이 지나면 변경이 반영된다', () => {
    const work = sessionSchema.parse({});
    expect(LIMIT).toBe(7200);
    expect(isReleased(work, UPDATE_AT - 1)).toBe(false);
    expect(isReleased(work, UPDATE_AT)).toBe(true);
    expect(isReleased({ ...work, updated: true }, 0)).toBe(true);
    expect(replyTo('2472번은요?', '', false)).toContain('아직');
    expect(replyTo('2472번은요?', '', true)).toContain('확정');
  });
  it('메모와 제출한 HTML의 주제에 맞춰 세 질문을 고른다', () => {
    const work = sessionSchema.parse({});
    const initial = getQuestions(work);
    const changed = getQuestions({
      ...work,
      source: '<p>결제 완료 시각</p>',
      notes: '상담 확인 후 엑셀로 저장',
    });
    expect(changed).toHaveLength(3);
    changed.forEach((question, index) =>
      expect(question).not.toEqual(initial[index]),
    );
  });
  it('초기 자료에는 변경분이 없고 원본 파일과 표의 열 수가 유효하다', () => {
    const dir = new URL('../../../../public/commerce-ops/', import.meta.url);
    const table = z.array(z.array(z.string())).min(1);
    const records = z
      .record(z.string(), table)
      .parse(JSON.parse(readFileSync(new URL('records.json', dir), 'utf8')));
    expect(Object.keys(records).sort()).toEqual([...INITIAL_FILES].sort());
    expect(records[CHANGE_FILE]).toBeUndefined();
    for (const file of [...INITIAL_FILES, CHANGE_FILE, 'initial.zip']) {
      expect(existsSync(new URL(file, dir))).toBe(true);
    }
    const changes = table.parse(
      JSON.parse(readFileSync(new URL('changes.json', dir), 'utf8')),
    );
    expect(changes).toHaveLength(6);
    for (const [head, ...rows] of [...Object.values(records), changes]) {
      expect(rows.every((row) => row.length === head.length)).toBe(true);
    }
  });
});
