import { readFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';
import { afterEach, expect, test, vi } from 'vitest';
import { getProblem, getProblemWithStatement } from './practice-catalog';
import { parsePracticeLink } from './practice-source';
import { createInputArchive } from './practice-download';
import {
  createStudio,
  getFiles,
  getMissingFiles,
} from '../components/solver/solver';
import {
  getSubmissionFields,
  submissionError,
} from '../components/solver/submission-fields';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('카카오 영상 문항의 형식과 원래 보기만 허용한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('kakao-video-check');
  if (!problem?.practice) throw Error('kakao-video-check');
  expect(getMissingFiles(problem, [])).toEqual([]);
  const fields = getSubmissionFields(problem.practice);
  const [radio, english, decimal, , multiple, integer] = fields;
  expect(fields).toHaveLength(7);
  if (radio.kind !== 'choice' || multiple.kind !== 'choice')
    throw Error('선택형');
  expect(radio.multiple).toBe(false);
  expect(multiple.multiple).toBe(true);
  expect(radio.options).toEqual(problem.practice.sections[1].items);
  expect(submissionError(radio, radio.options[0])).toBe('');
  expect(submissionError(radio, radio.options.join('\n'))).not.toBe('');
  expect(
    submissionError(multiple, multiple.options.slice(0, 2).join('\n')),
  ).toBe('');
  expect(submissionError(multiple, '다른 보기')).not.toBe('');
  expect(
    submissionError(
      multiple,
      [multiple.options[0], multiple.options[0]].join('\n'),
    ),
  ).not.toBe('');
  for (const [field, good, bad] of [
    [english, 'Two words', '한글'],
    [decimal, '0.25', '1:30'],
    [integer, '0', '1.3'],
  ] as const) {
    expect(submissionError(field, good)).toBe('');
    expect(submissionError(field, bad)).not.toBe('');
  }
});

test('JSON 배열 답안과 별첨이 필요한 문제를 구분한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  for (const id of ['kakao-menu', 'kakao-atlantis']) {
    const problem = await getProblem(id);
    if (!problem?.practice) throw Error(id);
    const field = getSubmissionFields(problem.practice).at(-1);
    if (!field) throw Error(id);
    expect(getMissingFiles(problem, [])).toEqual([]);
    expect(submissionError(field, '[{"id":"example"}]')).toBe('');
    for (const value of ['{}', '[', '[]'])
      expect(submissionError(field, value)).not.toBe('');
  }
  const handover = await getProblem('kakao-handover');
  if (!handover?.practice) throw Error('인수인계');
  expect(handover.practice.acceptFiles).toBe(true);
  expect(getSubmissionFields(handover.practice)).toHaveLength(3);
  expect(getMissingFiles(handover, [])).toEqual(['작성한 파일']);
});

test('삼일PwC는 업무 하나와 설계 설명 여섯 항목을 요구하며 부가 입력은 선택이다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const example = await getProblem('samilpwc-aurora');
  const fields = getSubmissionFields(example?.practice);
  expect(fields[0]).toMatchObject({ kind: 'choice', multiple: false });
  if (fields[0].kind === 'choice') expect(fields[0].options).toHaveLength(8);
  expect(fields.filter((f) => !f.optional)).toHaveLength(7);
  for (const field of fields.slice(1, 8)) {
    expect(field).toMatchObject({ kind: 'answer', maxLength: 1000 });
    expect(submissionError(field, '가'.repeat(1001))).not.toBe('');
    expect(submissionError(field, '가'.repeat(1000))).toBe('');
  }
  expect(fields[8]).toMatchObject({
    kind: 'answer',
    optional: true,
    maxLength: 2000,
  });
  for (const field of fields.slice(7))
    expect(submissionError(field, '')).toBe('');
});

test('AI 활용 문서의 질문을 추가 입력란으로 복제하지 않고 지정한 세트만 제공한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const postfeed = await getProblem('matic-postfeed', true);
  const nursery = await getProblem('unifa-nurserylog', true);
  if (!postfeed?.practice || !nursery?.practice) throw Error('공개 과제');
  expect(createStudio(postfeed).files).toEqual([]);
  expect(getSubmissionFields(postfeed.practice)).toEqual([]);
  expect(getMissingFiles(postfeed, [])).toEqual(['DESIGN.md', 'AI_LOG.md']);
  expect(getFiles(postfeed, createStudio(postfeed))[0].text).not.toContain(
    'assess.yml',
  );
  const statement = getFiles(nursery, createStudio(nursery))[0].text;
  expect(statement).toContain('BUG_SET_A.md');
  expect(statement).not.toMatch(/BUG_SET_[BC]\.md/);
  expect(statement).toContain('AI_USAGE.md');
  expect(
    getSubmissionFields(nursery.practice).map((field) => field.kind),
  ).toEqual(['answer', 'url']);
  expect(getMissingFiles(nursery, [])).toEqual([]);
});

test('지문 속 자료 ZIP은 해당 문제의 고정된 파일 목록만 쓴다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  for (const [id, count] of Object.entries({
    'kakao-menu': 8,
    'kakao-textfinder': 3,
    'kakao-atlantis': 170,
    'kakao-handover': 233,
    'kakao-battles': 2,
    'samilpwc-aurora': 72,
  })) {
    const problem = await getProblem(id);
    if (!problem?.practice) throw Error(id);
    const links = problem.practice.sections
      .flatMap((section) => section.items.map(parsePracticeLink))
      .filter((item) => item?.url.startsWith('/problems/'));
    const path = '/problems/' + id + '/inputs.json';
    expect(links.map((item) => item?.url)).toEqual([path]);
    expect(getFiles(problem, createStudio(problem))[0].text).toContain(path);
    const manifest = JSON.parse(await readFile('public' + path, 'utf8')) as {
      commit: string;
      files: { path: string; bytes: number; sha256: string }[];
    };
    expect(manifest.commit).toMatch(/^[a-f0-9]{40}$/);
    expect(manifest.files).toHaveLength(count);
    expect(new Set(manifest.files.map((file) => file.path)).size).toBe(count);
    for (const file of manifest.files) {
      expect(file.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(file.bytes).toBeGreaterThan(0);
      expect(file.path).not.toMatch(
        /(^|\/)\.\.?(\/|$)|\\|^\/|^(solution|answers?)\//i,
      );
    }
  }
  expect(parsePracticeLink('[파일](/problems/../inputs.json)')).toBeNull();
  expect(parsePracticeLink('[파일](/problems/test/answer.json)')).toBeNull();
});

const file = {
  path: '읽기/자료 1.txt',
  bytes: 3,
  sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
};
const index = {
  repository: 'org/test',
  commit: 'a'.repeat(40),
  directory: 'seed',
  files: [file],
};
test('ZIP에 바이트가 일치하는 파일만 넣고 상대 경로를 보존한다', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('abc'))
    .mockResolvedValueOnce(new Response('def'))
    .mockResolvedValueOnce(new Response('abcd'));
  vi.stubGlobal('fetch', fetchMock);
  const progress = vi.fn();
  const settings = { index, signal: new AbortController().signal, progress };
  const zip = await createInputArchive(settings);
  expect(fetchMock.mock.calls[0][0]).toBe(
    'https://raw.githubusercontent.com/org/test/' +
      index.commit +
      '/seed/' +
      encodeURI(file.path),
  );
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  expect(Object.keys(files)).toEqual([file.path]);
  expect(new TextDecoder().decode(files[file.path])).toBe('abc');
  expect(progress).toHaveBeenCalledWith(1, 1);
  for (let i = 0; i < 2; i++)
    await expect(createInputArchive(settings)).rejects.toThrow('내용이 변경');
  expect(progress).toHaveBeenCalledTimes(1);
});

test('외부 URL과 경로 이탈, 중복 파일, 이동 브랜치와 취소된 요청은 다운로드하지 않는다', async () => {
  const mock = vi.fn();
  vi.stubGlobal('fetch', mock);
  const settings = {
    index,
    signal: new AbortController().signal,
    progress: vi.fn(),
  };
  for (const invalid of [
    { repository: 'https://example.com' },
    { directory: '../other' },
    { commit: 'main' },
    { files: [file, file] },
    { files: [{ ...file, path: '/root' }] },
    { files: [{ ...file, path: 'a\\b' }] },
  ]) {
    await expect(
      createInputArchive({ ...settings, index: { ...index, ...invalid } }),
    ).rejects.toThrow();
  }
  await expect(
    createInputArchive({ ...settings, signal: AbortSignal.abort() }),
  ).rejects.toThrow();
  expect(mock).not.toHaveBeenCalled();
});

test('부록과 상대 참조를 같은 커밋에서 불러오고 일부라도 빠지면 로컬 지문으로 전환한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const id = 'officeagent-migration';
  const first =
    '# 과제\n\n[명세](./docs/PRD.md)\n[//]: # (hidden)\n[참고](https://)<br>설명';
  const second =
    '## 부록\n![그림](../diagram.png)\n[표](table.md)\n~~~\n[예시](keep.md)\n~~~';
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(first))
    .mockResolvedValueOnce(new Response(second))
    .mockResolvedValueOnce(new Response(first))
    .mockResolvedValueOnce(new Response('', { status: 404 }));
  vi.stubGlobal('fetch', fetchMock);
  const problem = await getProblemWithStatement(id, true);
  if (!problem?.practice?.statement || !problem.practice.sourceUrl)
    throw Error(id);
  const blob = problem.practice.sourceUrl.replace(/README\.md$/, '');
  const raw = blob
    .replace('github.com', 'raw.githubusercontent.com')
    .replace('/blob/', '/');
  const statement = problem.practice.statement;
  expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
    raw + 'README.md',
    raw + 'docs/PRD.md',
  ]);
  expect(statement).not.toContain('hidden');
  expect(statement).toContain('참고  \n설명');
  expect(statement).not.toContain('](https://)');
  expect(statement).toContain(blob + 'docs/PRD.md');
  expect(statement).toContain(blob + 'docs/table.md');
  expect(statement).toContain(raw + 'diagram.png');
  expect(statement).toContain('[예시](keep.md)');
  expect(getFiles(problem, createStudio(problem))[0].text).toBe(statement);
  expect(
    (await getProblemWithStatement(id))?.practice?.statement,
  ).toBeUndefined();
});
