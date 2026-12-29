import { zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { workspaceInput, workspaceCreate } from '@project-c/contracts';
import {
  checkAttachment,
  checkPaths,
  checkUploadName,
} from './material-check.js';
import { respondToQuestion } from './attempt-version.js';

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
