import { afterEach, expect, test, vi } from 'vitest';
import {
  createStudio,
  getFiles,
  getPathError,
  getMissingFiles,
  changeText,
  archiveStudio,
} from '../components/solver/solver';
import { getProblem, listProblems } from './practice-catalog';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('목록에는 게임 실습과 GitHub 과제만 있고 모든 파일이 고유한 경로로 열린다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const catalog = await listProblems();
  expect(catalog.map((entry) => entry.id)).toContain('game-ops');
  for (const { id } of catalog) {
    const problem = await getProblem(id, true);
    if (!problem?.practice) {
      throw new Error(id);
    }
    if (id !== 'game-ops') {
      expect(problem.practice.sourceUrl).toMatch(
        /^https:\/\/github\.com\/.+\/blob\/[0-9a-f]{40}\//,
      );
    }
    const studio = createStudio(problem);
    const files = getFiles(problem, studio);
    expect(files[0].text).toContain(problem.practice.sections[0].items[0]);
    expect(files[1].text).toContain(problem.practice.criteria[0]);
    expect(files.map((file) => file.name.toLowerCase())).toHaveLength(
      new Set(files.map((file) => file.name.toLowerCase())).size,
    );
    for (const material of problem.materials) {
      expect(material.text?.trim()).toBeTruthy();
      expect(studio.files.some((file) => file.name === material.path)).toBe(
        material.editable,
      );
    }
  }
});

test('검색은 회사명과 직무, 공백과 영문 대소문자를 처리한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  expect((await listProblems('무신사 수강 신청')).map((p) => p.id)).toEqual([
    'musinsa',
  ]);
  expect((await listProblems('tRackSuit 데이터')).map((p) => p.id)).toContain(
    'tracksuit',
  );
  expect(await listProblems('고객센터의 대기 시간')).toEqual([]);
});

test('게임 CSV는 읽기 전용이고 새로 쓴 프로젝트 파일만 제출된다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('game-ops', true);
  if (!problem) throw Error('game-ops');
  const studio = createStudio(problem);
  const files = getFiles(problem, studio);
  const data = files.find((file) => file.name === 'uploads/reports.csv');
  expect(data?.text).toContain('U104');
  const updated = changeText(studio, {
    name: 'src/index.html',
    text: '<h1>조사</h1>',
  });
  const result = archiveStudio(updated);
  expect(result.files[0].text).toBe('<h1>조사</h1>');
  expect(result.files).not.toContain(data);
});

test('제출 파일은 하위 폴더를 지원하고 경로 이탈, 중복, 폴더 충돌을 막는다', () => {
  const files = [{ name: 'docs/README.md', text: '' }];
  expect(getPathError('src/app/main.py', files)).toBe('');
  for (const name of [
    '../a.py',
    'src/../a.py',
    'src//a.py',
    '/tmp/a.py',
    'docs',
    'docs/readme.md',
    'docs/README.md/other',
  ]) {
    expect(getPathError(name, files)).not.toBe('');
  }
});

test('기본 URL만 변경해도 동일한 구조에서 목록, 지문과 첨부 자료를 읽는다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', 'https://example.test/bucket/tasks');
  const { readFile } = await import('node:fs/promises');
  const fetchMock = vi.fn(async (url: URL) => {
    const path = url.href.replace('https://example.test/bucket/tasks/', '');
    return new Response(await readFile('public/problems/' + path, 'utf8'));
  });
  vi.stubGlobal('fetch', fetchMock);
  expect((await getProblem('musinsa-size', true))?.materials).toHaveLength(6);
  expect(await getProblem('../other', true)).toBeUndefined();
  expect(fetchMock.mock.calls.map(([url]) => url.pathname)).toEqual([
    '/bucket/tasks/index.json',
    '/bucket/tasks/musinsa-size/manifest.json',
    '/bucket/tasks/musinsa-size/files.json',
    '/bucket/tasks/index.json',
  ]);
});

test('수강신청 언어별 파일과 대체 제출 형식을 구분하고 빈 파일을 제외한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('musinsa', true);
  if (!problem) throw Error('musinsa');
  for (const [language, path] of [
    ['Python', 'src/main.py'],
    ['JavaScript', 'src/server.js'],
    ['Java', 'src/main/java/Main.java'],
    ['Kotlin', 'src/main/kotlin/Main.kt'],
  ]) {
    expect(createStudio(problem, language).files.map((f) => f.name)).toContain(
      path,
    );
  }
  const files = [
    'src/demo.kt',
    'build.gradle.kts',
    'README.md',
    'CLAUDE.md',
    'docs/REQUIREMENTS.md',
    'prompts/history.md',
  ].map((name) => ({ name, text: '본문' }));
  expect(
    getMissingFiles(problem, [...files, { name: 'docs/API.md', text: ' ' }]),
  ).toEqual(['API 문서']);
  expect(
    getMissingFiles(problem, [
      ...files,
      { name: 'docs/openapi.yml', text: '명세' },
    ]),
  ).toEqual([]);
});
