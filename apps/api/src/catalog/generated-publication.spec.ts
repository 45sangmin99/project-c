import { expect, test } from 'vitest';
import { validatePackage } from './generated-publication.js';
import { statementBytes } from './freeze-problem.js';
function example() {
  const file = (kind: string, path: string, body: string) => ({
    kind,
    path,
    body,
    description: '파일 설명',
  });
  return {
    title: '업무 일지 확인',
    kind: 'sample',
    scene: '담당자가 두 표를 비교합니다.',
    client: '운영팀',
    request: '공개 표를 분석하세요.',
    difficulty: '보통',
    timeLimitMinutes: 90,
    conditions: [{ id: 1, topic: '검산 방법', answer: '합계 비교' }],
    files: [
      file('starter', 'input.csv', 'key,count\nA,7'),
      file('correct', 'correct.json', '{"result":"검산 성공"}'),
      file('wrong', 'wrong.json', '{"result":"검산 실패"}'),
      file('data', 'grading.json', '{"rule":"비공개"}'),
    ],
  };
}
test('출제 자료에서 제공 파일만 지문에 연결한다', () => {
  const data = example();
  const { starterFiles, files } = validatePackage(data);
  expect(files).toHaveLength(4);
  expect(starterFiles.map((f) => f.path)).toEqual(['input.csv']);
  const bytes = statementBytes({
    ...data,
    details: { scene: data.scene, attachments: starterFiles },
  });
  expect(bytes.toString()).toContain('input.csv');
  expect(bytes.toString()).not.toMatch(
    /검산 성공|비공개|wrong.json|grading.json|correct.json/,
  );
});
test('정답과 같은 오답 또는 누락된 평가 근거를 거부한다', () => {
  const data = example();
  data.files[2].body = data.files[1].body;
  expect(() => validatePackage(data)).toThrow();
  expect(() =>
    validatePackage({ ...example(), files: example().files.slice(0, 3) }),
  ).toThrow();
});
test('시작 자료로 예약 경로나 숨김 파일을 지정할 수 없다', () => {
  for (const path of [
    'PROBLEM.md',
    '../secret',
    'correct.json',
    'another.csv',
  ]) {
    const data = example();
    data.files[0].path = path;
    expect(() => validatePackage(data)).toThrow();
  }
});
