import { readFile, readdir } from 'node:fs/promises';
import { practiceReviews } from '@project-c/contracts/practice-review';
import { afterEach, expect, test, vi } from 'vitest';
import {
  createStudio,
  getFiles,
  getPathError,
  getMissingFiles,
  removeEmptyTemplates,
  changeText,
  archiveStudio,
} from '../components/solver/solver';
import {
  getSubmissionFields,
  submissionError,
} from '../components/solver/submission-fields';
import { inspectImplementation } from '../components/solver/implementation';
import {
  getProblem,
  getProblemWithStatement,
  listProblems,
} from './practice-catalog';
import {
  getArchiveUrl,
  getSourceLabel,
  isPracticeSource,
  parsePracticeLink,
} from './practice-source';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test('기업 과제의 공개 출처를 확인하고 모든 실습 파일을 고유한 경로로 연다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const ids: string[] = JSON.parse(
    await readFile('public/problems/index.json', 'utf8'),
  );
  const folders = (await readdir('public/problems', { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name);

  expect(ids).toContain('game-ops');
  expect(ids.toSorted()).toEqual([...practiceReviews.keys()].toSorted());
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.toSorted()).toEqual(folders.toSorted());
  for (const id of ids) {
    const problem = await getProblem(id, true);
    if (!problem?.practice) {
      throw new Error(id);
    }
    const { sourceUrl } = problem.practice;
    if (id === 'game-ops') {
      expect(sourceUrl).toBeNull();
    } else if (sourceUrl?.startsWith('https://github.com/')) {
      expect(sourceUrl).toMatch(
        /^https:\/\/github\.com\/.+\/blob\/[0-9a-f]{40}\//,
      );
    } else {
      if (!sourceUrl) throw Error(id);
      expect(isPracticeSource(sourceUrl)).toBe(true);
      if (problem.practice.review.basis !== '기업 공개 과제') {
        expect(getSourceLabel(sourceUrl)).not.toBe('기업 원문');
      }
      expect(getArchiveUrl(sourceUrl)).toBeNull();
    }
    const studio = createStudio(problem);
    const files = getFiles(problem, studio);
    for (const section of problem.practice.sections) {
      expect(files[0].text).toContain('## ' + section.title);
      if (section.intro) expect(files[0].text).toContain(section.intro);
      for (const item of section.items) expect(files[0].text).toContain(item);
    }
    expect(
      files.map((file) => file.name),
      id,
    ).not.toContain('평가 기준.md');
    expect(
      studio.files.map((file) => file.name),
      id,
    ).toEqual(
      problem.materials
        .filter((file) => file.editable)
        .map((file) => file.path),
    );
    const raw = JSON.parse(
      await readFile('public/problems/' + id + '/manifest.json', 'utf8'),
    );
    expect(raw, id).not.toHaveProperty('starters');
    expect(raw, id).not.toHaveProperty('criteria');
    if (sourceUrl) {
      expect(raw, id).not.toHaveProperty('questions');
      const links = files[0].text
        .split('\n')
        .filter((line) => line.startsWith('- ['))
        .map((line) => parsePracticeLink(line.slice(2))?.url);
      expect(links, id).not.toContain(undefined);
      expect(links, id).not.toContain(sourceUrl);
      expect(files[0].text, id).not.toMatch(
        /Sphinx|원문[은에을의]|참가자에 따르면|참가 후기|검산 사례|연습 시간|복원 범위|원본 저장소 ZIP 받기|제출 후 질문/,
      );
      expect(problem.practice.questions, id).toEqual([]);
      expect(problem.practice.difficulty, id).toBeUndefined();
      const labels = getSubmissionFields(problem.practice).map(
        (field) => field.label,
      );
      expect(labels, id).toHaveLength(new Set(labels).size);
    }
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

test('지문에 지정한 참고 자료만 외부 링크로 연다', () => {
  expect(isPracticeSource('https://toss.im/blog/article')).toBe(false);
  expect(isPracticeSource('https://toss.im.example.org/career/')).toBe(false);
  expect(isPracticeSource('https://www.kaggle.com/datasets/')).toBe(false);
  const url = 'https://www.kaggle.com/datasets/olistbr/marketing-funnel-olist';
  expect(parsePracticeLink('[데이터 설명](' + url + ')')).toEqual({
    label: '데이터 설명',
    url,
  });
  expect(
    parsePracticeLink('[자료](https://github.com.example.org/a)'),
  ).toBeNull();
  expect(parsePracticeLink('[자료](javascript:alert(1))')).toBeNull();
});

test('공개 목록에는 원문을 연결한 기업 과제만 표시한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const catalog = await listProblems();
  expect(catalog.map(({ id }) => id)).toEqual(
    expect.arrayContaining(['musinsa', 'toss-scheduling', 'artinus-ocr']),
  );
  for (const { id, basis } of catalog) {
    expect(basis).toBe('기업 공개 과제');
    const problem = await getProblem(id);
    if (id !== 'toss-scheduling')
      expect(problem?.practice?.originalMarkdown).toBe(true);
  }
});

test('검색은 회사명과 직무, 공백과 영문 대소문자를 처리한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  expect((await listProblems('무신사 수강 신청')).map((p) => p.id)).toEqual([
    'musinsa',
  ]);
  expect((await listProblems('pOsT-mAtH 백엔드')).map((p) => p.id)).toEqual([
    'postmath-meetup',
  ]);
  expect(await listProblems('올리브영 코파프로브')).toEqual([]);
  expect(await listProblems('하이닉스 버스노선')).toEqual([]);
  expect(await listProblems('GDPval')).toEqual([]);
  expect(await listProblems('고객센터의 대기 시간')).toEqual([]);
});

test('토스 공개 과제는 답변과 결과물 링크를 각각 확인한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const [entry] = await listProblems('토스 디자인');
  expect(entry.id).toBe('toss-scheduling');
  const problem = await getProblem(entry.id, true);
  if (!problem?.practice?.sourceUrl) throw Error(entry.id);
  const { sourceUrl, sections } = problem.practice;
  expect(sourceUrl).toBe('https://toss.im/career/designer-challenge-2026');
  expect(getSourceLabel(sourceUrl)).toBe('기업 원문');
  const prompts = sections.find((s) => s.collectAnswers)?.items;
  expect(prompts).toHaveLength(3);
  const fields = getSubmissionFields(problem.practice);
  expect(fields.map((field) => field.label)).toEqual([
    ...(prompts ?? []),
    '결과물 링크',
  ]);
  expect(fields.map((field) => field.kind)).toEqual([
    'answer',
    'answer',
    'answer',
    'url',
  ]);
  for (const field of fields)
    expect(submissionError(field, '   ')).toBeTruthy();
  expect(submissionError(fields[1], '설계한 이유')).toBe('');
  expect(submissionError(fields[3], 'https://example.org/flow')).toBe('');
  for (const invalid of [
    'javascript:alert(1)',
    'https:abc',
    'notaurl',
    'data:,text',
    'https://drive.google.com/file/d/1',
    'https://a.DRIVE.google.com./x',
  ]) {
    expect(submissionError(fields[3], invalid)).toBeTruthy();
  }
  const studio = createStudio(problem);
  expect(studio.files).toEqual([]);
  expect(getMissingFiles(problem, studio.files)).toEqual([]);
  expect(getFiles(problem, studio)[0].text).not.toMatch(
    /답변\.md|결과물\.txt|180분/,
  );
  expect(problem.timeLimitMinutes).toBeNull();
  expect(entry.hasFollowUp).toBe(false);
  const responses = Object.fromEntries(
    fields.map(({ label }, i) => [
      label,
      i === 3 ? 'https://example.org/flow' : '답변 ' + i,
    ]),
  );
  expect(archiveStudio({ ...studio, responses }).responses).toEqual(responses);
  const legacy = {
    ...studio,
    files: [
      { name: '답변.md', text: '이전 초안' },
      { name: '결과물.txt', text: '' },
      { name: '새 파일', text: '' },
    ],
  };
  expect(removeEmptyTemplates(entry.id, legacy).files).toEqual([
    legacy.files[0],
    legacy.files[2],
  ]);
});

test('제출처의 선택 조건과 링크 제외 규칙은 해당 과제에만 적용한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('respaid');
  const [repo, recording] = getSubmissionFields(problem?.practice);
  expect(submissionError(repo, '')).toBeTruthy();
  expect(submissionError(recording, '')).toBe('');
  expect(submissionError(recording, 'https://drive.google.com/file/d/1')).toBe(
    '',
  );
  expect(problem?.timeLimitMinutes).toBe(10);
  expect((await getProblem('heroku-scheduler'))?.timeLimitMinutes).toBeNull();
});

test('토스는 과제와 평가만 읽고 질문이 달라지거나 연결이 끊기면 로컬 조건을 유지한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const local = (await getProblem('toss-scheduling'))?.practice;
  const questions = local?.sections.find(
    (section) => section.collectAnswers,
  )?.items;
  if (!questions || !local) throw Error('질문 누락');
  const html = `<aside>접수 이력</aside><div id="task-detail">
    <h2 class="task-heading">${local.title}</h2>
    <div class="task-detail-body"><p>과제 배경</p><p>상황</p><p>요청</p></div>
    <div><h3 data-toggle-section="submission">제출 방식</h3>
      <p>세 가지 답변</p><ul>${questions.map((q) => '<li>' + q + '</li>').join('')}</ul>
      <p>결과물 링크</p><ul><li>링크 제출</li><li>드라이브 제외</li></ul>
    </div>
    <div><h3 data-toggle-section="notice">안내</h3><ul>${Array.from({ length: 6 }, (_, i) => '<li>안내 ' + i + '</li>').join('')}</ul></div>
  </div>
  <div id="evaluation"><h2>평가</h2>${Array.from({ length: 3 }, (_, i) => '<div class="eval-row"><b class="eval-label">항목 ' + i + '</b><p class="eval-desc">설명</p></div>').join('')}</div>`;
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(html))
      .mockResolvedValueOnce(
        new Response(html.replace(questions[0], '다른 질문')),
      )
      .mockRejectedValueOnce(new Error('offline')),
  );
  const problem = await getProblemWithStatement('toss-scheduling');
  if (!problem?.practice) throw Error('toss-scheduling');
  expect(problem.request).toContain('과제 배경');
  const md = getFiles(problem, createStudio(problem))[0].text;
  for (const item of [
    ...questions,
    '세 가지 답변',
    '링크 제출',
    '드라이브 제외',
    '안내 5',
    '항목 2',
  ])
    expect(md).toContain(item);
  expect(md).not.toMatch(/접수 이력|<li>/);
  expect(getSubmissionFields(problem.practice)).toEqual(
    getSubmissionFields(local),
  );
  for (let i = 0; i < 2; i++) {
    expect(
      (await getProblemWithStatement('toss-scheduling'))?.practice,
    ).toEqual(local);
  }
});

test('이전 CDN에 남아 있는 토스 연습용 양식과 제한 시간을 불러오지 않는다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', 'https://example.test/tasks/');
  const current = JSON.parse(
    await readFile('public/problems/toss-scheduling/manifest.json', 'utf8'),
  );
  const legacy = {
    ...current,
    timeNote: '연습 시간',
    timeLimitMinutes: 180,
    sections: [
      { title: '제출', items: ['Sphinx에서는 결과물.txt에 적으세요.'] },
    ],
    starters: ['답변.md', '결과물.txt'],
    submissionLinks: [],
    questions: ['하나', '둘', '셋', '넷', '다섯'],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: URL) =>
      Response.json(
        url.pathname.endsWith('/index.json') ? ['toss-scheduling'] : legacy,
      ),
    ),
  );
  const problem = await getProblem('toss-scheduling', true);
  if (!problem?.practice) throw Error('toss-scheduling');
  expect(problem.timeLimitMinutes).toBeNull();
  expect(getSubmissionFields(problem.practice)).toHaveLength(4);
  expect(problem.practice.questions).toEqual([]);
  expect(createStudio(problem).files).toEqual([]);
});

test('외부 파일 과제는 첨부를 지원하고 원래 지문에 없는 제출용 양식을 만들지 않는다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  for (const id of [
    'gdpval-bazaar',
    'gdpval-turnover',
    'gdpval-presses',
    'gdpval-shipping',
    'mcfox-ux',
  ]) {
    const problem = await getProblem(id, true);
    if (!problem?.practice) throw Error(id);
    expect(problem.practice.acceptFiles).toBe(true);
    expect(createStudio(problem).files).toEqual([]);
    const attachments = [{ key: 'file-key', name: '입력 자료.xlsx' }];
    expect(
      archiveStudio({ ...createStudio(problem), attachments }).attachments,
    ).toEqual(attachments);
  }
});

test('예전 목록이나 미검토 문제를 받아도 목록과 직접 링크에서 제외한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', 'https://example.test/tasks/');
  const retired = [
    'pagelab-film',
    'pagelab-content',
    'sourcegraph-pm',
    'musinsa-size',
    'mimo-mobile',
    'new-unreviewed',
  ];
  const fetchMock = vi.fn(async (url: URL) => {
    expect(url.pathname).toBe('/tasks/index.json');
    return Response.json(retired);
  });
  vi.stubGlobal('fetch', fetchMock);
  expect(await listProblems()).toEqual([]);
  for (const id of retired) expect(await getProblem(id, true)).toBeUndefined();
});

test('추천 대상과 출처는 목록과 상세에서 확인하고 풀이 지문에서는 제외한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  for (const [id, audience, basis, label] of [
    ['musinsa', '개발자용', '기업 공개 과제', 'GitHub 원문'],
    ['toss-scheduling', '디자이너용', '기업 공개 과제', '기업 원문'],
    ['sk-shuttle', '공용', '참가 기록 복원', '대회 안내'],
    ['oliveyoung-wellness', '공용', '참가 기록 복원', '참가 후기'],
    ['krafton-interview', '공용', '참가 기록 복원', '참가 후기'],
    ['myrealtrip-booking', '공용', '출제사 해설', '출제사 해설'],
    ['gdpval-bazaar', '공용', '공개 벤치마크', '벤치마크 원문'],
    ['nasa-habitat', '디자이너용', '대회 공개 문제', '대회 원문'],
  ]) {
    const found = (await listProblems(audience)).find(
      (entry) => entry.id === id,
    );
    if (basis === '기업 공개 과제') {
      expect(found).toMatchObject({ audience, basis });
    } else {
      expect(found).toBeUndefined();
    }
    const problem = await getProblem(id);
    if (!problem?.practice?.sourceUrl) throw Error(id);
    expect(problem.practice.review).toMatchObject({ audience, basis });
    expect(getSourceLabel(problem.practice.sourceUrl)).toBe(label);
    expect(getFiles(problem, createStudio(problem))[0].text).not.toContain(
      basis,
    );
  }
});

test('자체 검산용 가상 입력과 임의로 고른 NASA 표본을 과제 자료와 분리한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  for (const id of ['sk-shuttle', 'nasa-outdoors']) {
    const problem = await getProblem(id, true);
    expect(problem?.materials).toEqual([]);
    expect(problem?.practice?.files).toBeUndefined();
    expect(await readdir('public/problems/' + id)).not.toContain('files.json');
  }
});

test('원본 저장소만 ZIP을 제공하며 특정 절로 가는 링크는 제외한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const handbook =
    'https://github.com/example/team/blob/' +
    'f'.repeat(40) +
    '/handbook.md#interview';
  expect(getArchiveUrl(handbook)).toBeNull();
  const original = (await getProblem('musinsa'))?.practice?.sourceUrl;
  if (!original) throw Error('musinsa');
  expect(getArchiveUrl(original)).toBe(
    original.replace('/blob/', '/archive/').replace('/PROBLEM.md', '.zip'),
  );
});

test('게임 CSV는 읽기 전용이고 새로 쓴 프로젝트 파일만 제출된다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('game-ops', true);
  if (!problem) throw Error('game-ops');
  const studio = createStudio(problem);
  const files = getFiles(problem, studio);
  const data = files.find((file) => file.name === 'uploads/reports.csv');
  expect(data?.text).toContain('U104');
  studio.files.push({ name: 'src/index.html', text: '' });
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
  const fetchMock = vi.fn(async (url: URL) => {
    const path = url.href.replace('https://example.test/bucket/tasks/', '');
    return new Response(await readFile('public/problems/' + path, 'utf8'));
  });
  vi.stubGlobal('fetch', fetchMock);
  expect((await getProblem('game-ops', true))?.materials).toHaveLength(9);
  expect(await getProblem('../other', true)).toBeUndefined();
  expect(fetchMock.mock.calls.map(([url]) => url.pathname)).toEqual([
    '/bucket/tasks/index.json',
    '/bucket/tasks/game-ops/manifest.json',
    '/bucket/tasks/game-ops/files.json',
    '/bucket/tasks/index.json',
  ]);
});

test('무신사는 원문에 없는 시작 파일과 질문을 만들지 않는다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const id = 'musinsa';
  const problem = await getProblem(id, true);
  if (!problem?.practice) throw Error(id);
  const studio = createStudio(problem);
  expect(studio.files).toEqual([]);
  expect(problem.practice.questions).toEqual([]);
  expect(getFiles(problem, studio).map((file) => file.name)).toEqual([
    '문제 설명.md',
  ]);
  expect(getFiles(problem, studio)[0].name).toBe('문제 설명.md');
});

test('이전 기본 파일은 비어 있을 때만 제거하고 직접 만든 파일은 보존한다', () => {
  const studio = createStudio();
  studio.files = [
    'README.md',
    'AGENTS.md',
    'docs/REQUIREMENTS.md',
    'docs/API.md',
    'prompts/session.md',
    'src/main.py',
    'requirements.txt',
    'notes.txt',
  ].map((name) => ({ name, text: name === 'src/main.py' ? 'print(1)' : '' }));
  expect(removeEmptyTemplates('musinsa', studio).files).toEqual([
    studio.files[5],
    studio.files[7],
  ]);
  expect(removeEmptyTemplates('another', studio)).toBe(studio);
});

test('상세와 풀이에 지정된 커밋 원문을 쓰며 읽지 못하면 로컬 지문을 보존한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const text = '# 원문\n\n## 제출물 구조\n\n원본 지문';
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(text))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', fetchMock);
  const problem = await getProblemWithStatement('musinsa', true);
  if (!problem?.practice) throw Error('musinsa');
  expect(fetchMock.mock.calls[0][0]).toBe(
    problem.practice.sourceUrl
      ?.replace('github.com', 'raw.githubusercontent.com')
      .replace('/blob/', '/'),
  );
  expect(problem.practice.statement).toBe(text);
  expect(getFiles(problem, createStudio(problem))[0].text).toBe(text);
  const fallback = await getProblemWithStatement('musinsa');
  expect(fallback?.practice?.statement).toBeUndefined();
  expect(fallback?.practice?.sections.length).toBeGreaterThan(0);
});

test('제출물의 소스와 빌드 설정을 대조하고 문서와 빈 파일은 언어 판별에서 제외한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const problem = await getProblem('musinsa', true);
  const rule = problem?.practice?.implementation;
  if (!problem || !rule) throw Error('musinsa');
  for (const [language, path, build] of [
    ['Python', 'src/app.py', 'pyproject.toml'],
    ['JavaScript', 'src/api/server.mjs', 'package.json'],
    ['Java', 'src/main/java/Api.java', 'build.gradle.kts'],
    ['Kotlin', 'src/college/App.kt', 'pom.xml'],
  ]) {
    const written = [
      { name: path, text: 'code' },
      { name: build, text: 'config' },
      { name: 'src/main.py', text: '  ' },
      { name: 'docs/helper.js', text: 'test' },
      { name: 'src/test/java/Test.java', text: 'test' },
    ];
    expect(inspectImplementation(rule, written)).toEqual({
      languages: [language],
      missing: [],
    });
  }
  expect(
    inspectImplementation(rule, [{ name: 'src/info.md', text: 'Kotlin' }])
      .languages,
  ).toEqual([]);
  expect(
    inspectImplementation(rule, [
      { name: 'src/a.py', text: 'print(1)' },
      { name: 'package.json', text: '{}' },
    ]).missing,
  ).toEqual(['빌드 설정']);
  expect(
    inspectImplementation({ allowed: ['Scala'] }, [
      { name: 'Fees.scala', text: 'object Fees' },
    ]),
  ).toEqual({ languages: ['Scala'], missing: [] });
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

test('언어 파일이 먼저 저장된 예전 무신사 초안에서 빈 양식만 제거한다', () => {
  const studio = createStudio();
  studio.files = [
    'src/main.py',
    'requirements.txt',
    'README.md',
    'AGENTS.md',
    'docs/REQUIREMENTS.md',
    'docs/API.md',
    'prompts/session.md',
    'memo.md',
  ].map((name) => ({ name, text: name === 'README.md' ? '직접 쓴 초안' : '' }));
  studio.opened = ['README.md', 'docs/API.md', 'memo.md'];
  const updated = removeEmptyTemplates('musinsa', studio);
  expect(updated.files).toEqual([studio.files[2], studio.files[7]]);
  expect(updated.opened).toEqual(['README.md', 'memo.md']);
  expect(removeEmptyTemplates('musinsa', updated)).toBe(updated);
});

test('예전 수강신청 양식과 이름이 다른 사용자 파일은 비어 있어도 그대로 둔다', () => {
  const studio = createStudio();
  studio.files = [
    'README.md',
    'AGENTS.md',
    'docs/REQUIREMENTS.md',
    'docs/API.md',
    'prompts/session.md',
    'src/answer.py',
    'notes.txt',
  ].map((name) => ({ name, text: '' }));
  expect(removeEmptyTemplates('musinsa', studio).files).toEqual(
    studio.files.slice(5),
  );
});
