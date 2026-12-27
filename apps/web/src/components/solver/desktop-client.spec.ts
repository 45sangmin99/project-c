import { createHash, randomUUID } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { desktopRequest } from '../../lib/desktop';
import { getProblem, listProblems } from '../../lib/practice-catalog';
import { mergeSnapshot, seed } from './desktop-client';
import { createStudio, getFiles } from './solver';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test('공개 문제와 숫자 문제에서 언어별 자료 및 편집 권한을 그대로 전송한다', async () => {
  vi.stubEnv('PROBLEM_BASE_URL', '');
  const ids = (await listProblems()).map((item) => item.id);
  ids.push(...Array.from({ length: 10 }, (_, i) => String(i + 1001)));
  const owner = randomUUID();
  for (const id of ids) {
    const problem = await getProblem(id, true);
    if (!problem) throw new Error(id);
    for (const language of problem.practice?.languages?.map((v) => v.name) ?? [
      '',
    ]) {
      const studio = createStudio(problem, language);
      const files = getFiles(problem, studio);
      const send = vi.fn(async (_url: string, init: RequestInit) => {
        const data = desktopRequest.parse(JSON.parse(String(init.body)));
        if (data.action !== 'seed') throw new Error('seed');
        expect(data.owner).toBe(owner);
        expect(data.files).toEqual(
          files.map((f) => ({ ...f, editable: studio.files.includes(f) })),
        );
        expect(Buffer.byteLength(String(init.body))).toBeLessThan(1536 * 1024);
        return Response.json({});
      });
      vi.stubGlobal('fetch', send);
      const remote = await seed(owner, { ...problem, agent: 'Codex' }, studio);
      expect(Object.keys(remote.revision)).toEqual(
        studio.files.map((f) => f.name),
      );
      expect(send).toHaveBeenCalledOnce();
    }
  }
});

test('편집기와 CLI의 변경을 병합하고 동시 편집 파일을 덮어쓰지 않는다', async () => {
  const local = [
    { name: 'a', text: 'local' },
    { name: 'b', text: 'base' },
    { name: 'c', text: 'local' },
  ];
  const hash = createHash('sha256').update('base').digest('hex');
  const result = await mergeSnapshot(
    local,
    [
      { name: 'a', text: 'remote' },
      { name: 'b', text: 'remote' },
      { name: 'c', text: 'base' },
      { name: 'd', text: 'new' },
    ],
    { a: hash, b: hash, c: hash },
  );
  expect(result.conflicts).toEqual(['a']);
  expect(result.files.map((f) => f.text)).toEqual([
    'local',
    'remote',
    'local',
    'new',
  ]);
});
