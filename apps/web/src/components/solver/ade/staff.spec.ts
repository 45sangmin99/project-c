import { expect, it } from 'vitest';
import { groupTalks, listStaff, parseSource, sourceOf } from './staff';

const care = {
  id: 'care',
  name: '정하윤',
  team: '고객경험팀',
  role: '알림 대상',
  opening: [{ text: '안녕하세요.' }, { file: 'data/a.csv', note: '8건' }],
};
const legal = { id: 'legal', name: '서지안', team: '법무팀', role: '규정' };

it('담당자마다 말을 나누고 읽지 않은 수를 따로 센다', () => {
  const lines = [
    { role: 'me', text: '밤에는요?', person: 'legal', at: 1 },
    { role: 'staff', text: '안 돼요.', person: 'legal', at: 1 },
  ];
  const [first, second] = groupTalks([care, legal], lines, { legal: 0 });
  expect(first.lines.map(({ file }) => file)).toEqual([
    undefined,
    'data/a.csv',
  ]);
  expect(first.unread).toBe(2);
  expect(second.lines).toHaveLength(2);
  expect(second.unread).toBe(1);
});

it('읽은 기록이 없으면 이미 물어본 사람의 말은 읽은 것으로 본다', () => {
  const lines = [
    { role: 'me', text: '몇 명이요?', person: 'care' },
    { role: 'staff', text: '두 배까지요.', person: 'care' },
  ];
  expect(groupTalks([care], lines, {})[0].unread).toBe(0);
});

it('담당자를 적지 않은 문제에서는 한 사람이 모든 질문을 받는다', () => {
  const staff = listStaff(undefined, '마을도서관');
  const lines = [
    { role: 'me', text: '언제요?' },
    { role: 'staff', text: '오전 10시요.' },
  ];
  expect(groupTalks(staff, lines, {})[0].lines).toHaveLength(2);
  expect(listStaff([], '마을도서관')).toEqual([]);
});

it('확인한 내용이 나온 자리를 다시 찾는다', () => {
  expect(parseSource(sourceOf('care', 3))).toEqual({
    person: 'care',
    index: 3,
  });
  expect(parseSource('3')).toBeUndefined();
});
