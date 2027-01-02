import { createHash } from 'node:crypto';
import type { Database } from '@project-c/database';
import { expect, test } from 'vitest';
import { generatedFiles, validatePackage } from './generated-publication.js';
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

function application() {
  const data = example();
  const pdf = Buffer.from('%PDF-1.4\n%시험 자료\n%%EOF\n');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const binary = (path: string, bytes: Buffer) => ({
    kind: 'starter',
    path,
    encoding: 'base64',
    body: bytes.toString('base64'),
    description: '활용평가 자료',
  });
  const [brief, evidence] = [
    binary('brief.pdf', pdf),
    binary('evidence.png', png),
  ];
  return {
    ...data,
    kind: 'application',
    files: [brief, evidence, ...data.files.slice(1)],
  };
}

test('활용평가는 PDF와 PNG를 디코딩한 바이트로 검증하고 그 바이트를 업로드한다', async () => {
  const data = application();
  const db = {
    execute: async () => ({ rows: [{ package: data }] }),
  } as unknown as Database;
  const { starterFiles } = validatePackage(data);
  expect(starterFiles.map((file) => file.path)).toEqual([
    'brief.pdf',
    'evidence.png',
  ]);
  const uploaded = await generatedFiles(db, 'test-version');
  for (const [index, file] of starterFiles.entries()) {
    const expected = Buffer.from(data.files[index].body, 'base64');
    expect(file.size).toBe(expected.length);
    expect(file.sha256).toBe(
      createHash('sha256').update(expected).digest('hex'),
    );
    expect(uploaded.get(file.path)).toEqual(expected);
  }
  expect(uploaded.get('grading.json')?.toString()).toBe('{"rule":"비공개"}');
});

test('활용평가에 자료가 누락되거나 비공개 파일로 전달되면 거부한다', () => {
  for (const index of [0, 1]) {
    const data = application();
    const files = data.files.filter((_, i) => i !== index);
    expect(() => validatePackage({ ...data, files })).toThrow();
    data.files[index].kind = 'data';
    expect(() => validatePackage(data)).toThrow();
  }
});

test('유형·경로·인코딩과 바이너리 서명이 일치하는 자료만 허용한다', () => {
  const data = application();
  for (const kind of ['knowledge', 'professional', 'sample']) {
    expect(() => validatePackage({ ...data, kind })).toThrow();
  }
  for (const change of [
    { body: data.files[1].body },
    { body: data.files[0].body + ' ' },
    { body: 'X'.repeat(250001) },
    { encoding: undefined },
    { path: 'materials.md' },
    { path: 'other.pdf' },
  ]) {
    const files = [{ ...data.files[0], ...change }, ...data.files.slice(1)];
    expect(() => validatePackage({ ...data, files })).toThrow();
  }
});

test('지식·전문평가의 텍스트 자료는 기존 UTF-8 경로를 유지한다', () => {
  for (const kind of ['knowledge', 'professional']) {
    const data = example();
    data.files[0].path = 'materials.md';
    data.files[0].body = '응시자용 자료';
    expect(
      validatePackage({ ...data, kind })
        .contents.get('materials.md')
        ?.toString(),
    ).toBe('응시자용 자료');
  }
});

function professional() {
  const data = application();
  const ledger = {
    ...data.files[0],
    path: 'ledger.xlsx',
    encoding: 'base64',
    body: Buffer.from('504b030414000000', 'hex').toString('base64'),
  };
  const events = {
    kind: 'starter',
    path: 'events.txt',
    body: '08:09 배치 시작\n08:10 재시도',
    description: '처리 이력',
  };
  return {
    ...data,
    kind: 'professional',
    files: [ledger, events, ...data.files],
  };
}

test('활용평가에서 두 원본에 정정 기록을 추가할 수 있고 원장 혼입은 차단한다', () => {
  const base = application();
  const events = professional().files[1];
  const data = { ...base, files: [...base.files, events] };
  expect(
    validatePackage(data).contents.get('events.txt')?.toString(),
  ).toContain('배치');
  expect(() =>
    validatePackage({
      ...data,
      files: [...data.files, professional().files[0]],
    }),
  ).toThrow();
});
test('전문평가의 엑셀·PDF·PNG·TXT 원본 바이트와 공개 목록을 확인한다', () => {
  const data = professional();
  const { starterFiles, contents } = validatePackage(data);
  expect(starterFiles.map((f) => f.path)).toEqual([
    'ledger.xlsx',
    'events.txt',
    'brief.pdf',
    'evidence.png',
  ]);
  expect(contents.get('ledger.xlsx')).toEqual(
    Buffer.from(data.files[0].body, 'base64'),
  );
  expect(contents.get('events.txt')).toEqual(
    Buffer.from(data.files[1].body, 'utf8'),
  );
});

test('전문평가 4종 묶음은 텍스트 대체본만 추가로 허용하며 누락과 유형 혼용을 거부한다', () => {
  const data = professional();
  const withText = [...data.files, { ...data.files[1], path: 'materials.md' }];
  expect(
    validatePackage({ ...data, files: withText }).starterFiles,
  ).toHaveLength(5);
  for (let index = 0; index < 4; index++) {
    const files = data.files.filter((_, i) => i !== index);
    expect(() => validatePackage({ ...data, files })).toThrow();
  }
  for (const path of ['input.csv', 'extra.txt']) {
    const files = [...data.files, { ...data.files[1], path }];
    expect(() => validatePackage({ ...data, files })).toThrow();
  }
  for (const kind of ['application', 'knowledge', 'sample']) {
    expect(() => validatePackage({ ...data, kind })).toThrow();
  }
});

test('전문평가 엑셀의 ZIP 서명과 텍스트의 UTF-8 인코딩을 검증한다', () => {
  const data = professional();
  for (const ledger of [
    { ...data.files[0], body: data.files[2].body },
    { ...data.files[0], encoding: undefined },
    { ...data.files[0], path: 'other.xlsx' },
  ]) {
    expect(() =>
      validatePackage({ ...data, files: [ledger, ...data.files.slice(1)] }),
    ).toThrow();
  }
  for (const events of [
    { ...data.files[1], encoding: 'base64' },
    { ...data.files[1], body: 'abc\0' },
    { ...data.files[1], body: '\ud800' },
    { ...data.files[1], path: 'other.txt' },
  ]) {
    expect(() =>
      validatePackage({
        ...data,
        files: [data.files[0], events, ...data.files.slice(2)],
      }),
    ).toThrow();
  }
});
