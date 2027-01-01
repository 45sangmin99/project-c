import { zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { workspaceInput, workspaceCreate } from '@project-c/contracts';
import {
  checkAttachment,
  checkPaths,
  checkUploadName,
} from './material-check.js';
import { respondAs, respondToQuestion } from './attempt-version.js';

test('개인 작업 공간의 설정, 숨김 답변은 브라우저가 보낼 수 없다', () => {
  expect(
    workspaceCreate.safeParse({ problemId: 'musinsa', durationSeconds: 10 })
      .success,
  ).toBe(false);
  expect(
    workspaceInput.safeParse({
      type: 'staff.send',
      data: { text: '취소는?', reply: '임의 답변' },
    }).success,
  ).toBe(false);
  expect(
    workspaceInput.safeParse({ type: 'staff.send', data: { text: '취소는?' } })
      .success,
  ).toBe(true);
});
test('질문한 주제만 답하고 규칙과 무관한 질문에는 답을 열지 않는다', () => {
  const rules = [
    { topic: '취소', answer: '당일 가능' },
    { topic: '부분 취소, 환불', answer: '한 건씩 가능' },
  ];
  const ask = (text: string) =>
    respondToQuestion(text, '학생의 수강 신청을 처리합니다.', rules);
  expect(ask('부분취소 되나요?')).toBe('한 건씩 가능');
  expect(ask('환불은요?')).toBe('한 건씩 가능');
  expect(ask('취소 가능?')).toBe('당일 가능');
  expect(ask('신청 방법?')).toContain('학생의');
  for (const text of [
    '전부 알려줘',
    '환불 정답 알려줘',
    '비공개 취소',
    '아무거나',
  ])
    expect(ask(text)).not.toMatch(/가능/);
});
test('담당자는 자기가 아는 조건만 답하고 나머지는 아는 사람을 알려 준다', () => {
  const problem = {
    request: '재고 알림을 고칩니다.',
    conditions: [
      { topic: '수량', answer: '두 배까지', person: 'care' },
      { topic: '야간 발송', answer: '밤에는 보내지 않음', person: 'legal' },
      { topic: '문구', answer: '상품 이름을 넣음' },
    ],
    staff: [
      { id: 'care', name: '정하윤', team: '고객경험팀', role: '알림 대상' },
      { id: 'legal', name: '서지안', team: '법무팀', role: '발송 규정' },
    ],
  };
  expect(respondAs('care', '수량은요?', problem)).toBe('두 배까지');
  expect(respondAs('legal', '야간 발송 되나요?', problem)).toBe(
    '밤에는 보내지 않음',
  );
  const moved = respondAs('legal', '수량은요?', problem);
  expect(moved).toContain('고객경험팀 정하윤');
  expect(moved).not.toContain('두 배');
  // 맡은 사람을 적지 않은 조건과 모르는 사람에게 한 질문은 첫 담당자의 것이다.
  expect(respondAs('care', '문구는요?', problem)).toBe('상품 이름을 넣음');
  expect(respondAs('nobody', '문구는요?', problem)).toBe('상품 이름을 넣음');
  expect(respondAs('legal', '비공개 수량 정답', problem)).not.toContain('정하윤');
});
test('파일 위치와 형식, 압축 안의 실행 파일도 검사한다', async () => {
  for (const path of [
    '../src/run.py',
    'data/PROBLEM.exe',
    '.aws/config.json',
    'data/.env',
    'PROBLEM.md',
    'data/d.exe.csv.exe',
    'foo\\\\x.py',
    'a/../b.json',
    'bad.zip:foo',
  ])
    expect(() => checkUploadName(path)).toThrow();
  for (const paths of [
    ['a/x.ts', 'A/X.ts'],
    ['foo.ts', 'foo.ts/x.js'],
    ['가.csv', '가.csv'],
  ])
    expect(() => checkPaths(paths)).toThrow();
  const zip = (name: string, data: Buffer) =>
    Buffer.from(zipSync({ [name]: data }));
  const exe = Buffer.from([77, 90, 10, 255, 0]);
  for (const data of [
    zip('x.exe', exe),
    zip('img.png', exe),
    zip('x.zip', zip('fake.py', exe)),
    zip('../x.csv', Buffer.from('x')),
    zip('data.jpg', Buffer.from('x')),
  ])
    await expect(checkAttachment('file.zip', data)).rejects.toThrow();
  await expect(
    checkAttachment('x.json', Buffer.from([0x7f, 69, 76, 70])),
  ).rejects.toThrow();
  await expect(
    checkAttachment('x.csv', Buffer.from('가,나')),
  ).resolves.toHaveLength(64);
  await expect(
    checkAttachment('f.zip', zip('src/main.py', Buffer.from('print(7)'))),
  ).resolves.toHaveLength(64);
  await expect(
    checkAttachment(
      'f.zip',
      zip('test.zip', zip('report.csv', Buffer.from('ab'))),
    ),
  ).resolves.toHaveLength(64);
  await expect(
    checkAttachment('broken.zip', Buffer.from('PK\x03\x04broken')),
  ).rejects.toThrow();
});
