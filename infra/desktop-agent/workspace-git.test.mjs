import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { parseConflicts, Repository, runGit, validBranch } from './workspace/git.mjs';

const env = { PATH: process.env.PATH, GIT_CONFIG_SYSTEM: new URL('./workspace/gitconfig', import.meta.url).pathname };
async function start(t, files = { 'README.md': '제목\n\n본문\n\n끝\n', 'src/a.js': 'a\n' }) {
  const base = await realpath(await mkdtemp(join(tmpdir(), 'sphinx-git-')));
  t.after(() => rm(base, { recursive: true, force: true }));
  const directory = join(base, 'workspace');
  const put = async (path, text, tree) => {
    const file = join(tree ? repo.path(tree) : directory, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, text);
  };
  const moved = [];
  const repo = new Repository({
    directory, trees: join(base, 'worktrees'), env,
    onChange: (paths, run) => { moved.push(paths); return run(); },
  });
  for (const [path, text] of Object.entries(files)) await put(path, text);
  await repo.open();
  const read = (path, tree) => readFile(join(tree ? repo.path(tree) : directory, path), 'utf8');
  const tree = async (id = 'main') => (await repo.state()).trees.find((item) => item.id === id);
  return { base, directory, repo, put, read, tree, moved };
}

test('받은 파일로 첫 커밋을 만들고, 제출되지 않는 파일은 목록에 넣지 않는다', async (t) => {
  const { repo, put, tree } = await start(t);
  await put('node_modules/x/index.js', 'x');
  await put('.env', 'SECRET=1');
  await put('src/a.js', 'a\nb\n');
  await put('새 파일.txt', '하나\n둘\n');
  await rm(join(repo.directory, 'README.md'));
  assert.deepEqual((await tree()).changes, [
    { path: 'README.md', kind: 'deleted', added: 0, removed: 5 },
    { path: 'src/a.js', kind: 'modified', added: 1, removed: 0 },
    { path: '새 파일.txt', kind: 'added', added: 2, removed: 0 },
  ]);
  const { commits, branches } = await repo.state();
  assert.deepEqual([commits.length, commits[0].message, commits[0].author, branches[0].name], [1, '시작 파일', '응시자', 'main']);
});

test('고른 파일만 커밋하고 나머지와 응시자가 골라 둔 것은 그대로 둔다', async (t) => {
  const { repo, put, tree } = await start(t);
  await put('src/a.js', 'x\n');
  await put('b.txt', 'b\n');
  await put('c.txt', 'c\n');
  await repo.git(['add', 'c.txt']);
  const done = await repo.commit({ tree: 'main', message: '둘만\n\n본문', paths: ['src/a.js', 'b.txt', '없는 파일'] });
  assert.deepEqual([done.files, done.added, done.removed, done.branch], [2, 2, 1, 'main']);
  assert.deepEqual((await tree()).changes.map((file) => file.path), ['c.txt']);
  assert.equal((await repo.git(['diff', '--cached', '--name-only'])).text.trim(), 'c.txt');
  assert.deepEqual((await repo.show(done.commit)).map((file) => file.path), ['b.txt', 'src/a.js']);
  await assert.rejects(repo.commit({ tree: 'main', message: '빈 것', paths: ['src/a.js'] }), { code: 'NOTHING' });
});

test('저장소에 심은 훅과 외부 비교 프로그램을 실행하지 않는다', async (t) => {
  const { repo, put, base } = await start(t);
  const trap = join(base, 'trap');
  for (const hook of ['pre-commit', 'post-commit', 'post-checkout', 'reference-transaction', 'post-merge'])
    await writeFile(join(repo.directory, '.git/hooks', hook), `#!/bin/sh\necho ${hook} >> ${trap}\n`, { mode: 0o755 });
  await repo.git(['config', 'diff.external', `echo external >> ${trap}; true`]);
  await repo.git(['config', 'core.fsmonitor', `echo monitor >> ${trap}; true`]);
  await put('b.txt', 'b\n');
  await repo.state();
  await repo.commit({ tree: 'main', message: 'm', paths: ['b.txt'] });
  await repo.createTree({ branch: 'side' });
  await repo.diff({ tree: 'main', path: 'b.txt', from: 'head' });
  assert.equal(existsSync(trap), false);
});

test('브랜치를 바꿀 때 커밋하지 않은 변경은 따라가고, 겹치면 바꾸지 않는다', async (t) => {
  const { repo, put, read, tree } = await start(t);
  await repo.createBranch({ tree: 'main', branch: 'feature/알림' });
  await put('src/a.js', 'feature\n');
  await repo.commit({ tree: 'main', message: '기능', paths: ['src/a.js'] });
  await put('memo.txt', '따라간다\n');
  assert.deepEqual(await repo.switchBranch({ tree: 'main', branch: 'main' }), { branch: 'main' });
  assert.equal(await read('src/a.js'), 'a\n');
  assert.equal(await read('memo.txt'), '따라간다\n');
  await put('src/a.js', '겹친다\n');
  const { clash } = await repo.switchBranch({ tree: 'main', branch: 'feature/알림' });
  assert.deepEqual(clash, ['src/a.js']);
  assert.equal((await tree()).branch, 'main');
  assert.equal(await read('src/a.js'), '겹친다\n');
});

test('워크트리는 커밋한 파일로 시작하고, main과 견준 변경과 비교 내용을 준다', async (t) => {
  const { repo, put, tree, read } = await start(t);
  await put('dirty.txt', '따라가지 않는다');
  const made = await repo.createTree({ branch: 'docs/stock' });
  assert.deepEqual(made, { id: 'docs-stock', branch: 'docs/stock' });
  await assert.rejects(read('dirty.txt', made.id));
  await put('src/a.js', '커밋\n', made.id);
  await repo.commit({ tree: made.id, message: '하나', paths: ['src/a.js'] });
  await put('src/a.js', '커밋\n더\n', made.id);
  const state = await tree(made.id);
  assert.deepEqual(state.changes.map(({ path, added, removed }) => [path, added, removed]), [['src/a.js', 1, 0]]);
  assert.deepEqual(state.fromMain.map(({ path, added, removed }) => [path, added, removed]), [['src/a.js', 2, 1]]);
  const head = await repo.diff({ tree: made.id, path: 'src/a.js', from: 'head' });
  assert.deepEqual([head.before.text, head.after.text], ['커밋\n', '커밋\n더\n']);
  assert.equal((await repo.diff({ tree: made.id, path: 'src/a.js', from: 'main' })).before.text, 'a\n');
  await assert.rejects(repo.createTree({ branch: 'docs/stock' }), { code: 'EXISTS' });
  await assert.rejects(repo.switchBranch({ tree: 'main', branch: 'docs/stock' }), { code: 'IN_USE' });
});

test('겹치지 않은 수정은 저절로 합치고, 충돌은 고른 대로 합친다', async (t) => {
  const { repo, put, read, moved } = await start(t);
  const { id } = await repo.createTree({ branch: 'side' });
  await put('README.md', '제목 B\n\n본문\n\n끝 B\n', id);
  await put('new.txt', '새 파일\n', id);
  await repo.commit({ tree: id, message: '옆', paths: ['README.md', 'new.txt'] });
  await put('README.md', '제목 A\n\n본문\n\n끝\n');
  await repo.commit({ tree: 'main', message: '앞', paths: ['README.md'] });
  assert.deepEqual((await repo.state()).merges, [{ branch: 'side', files: 2, conflicts: 1 }]);
  const plan = await repo.mergePlan('side');
  const [file] = plan.files;
  assert.deepEqual(file.parts, [
    { ours: ['제목 A'], base: ['제목'], theirs: ['제목 B'] }, { lines: ['', '본문', '', '끝 B'] },
  ]);
  const pick = { branch: 'side', ours: plan.ours, theirs: plan.theirs };
  await assert.rejects(repo.merge(pick), { code: 'CONFLICT' });
  const resolutions = { 'README.md': { text: '제목 A와 B\n\n본문\n\n끝 B\n' } };
  // main에 커밋하지 않은 같은 파일이 있으면 덮어쓰지 않는다.
  await put('README.md', '쓰는 중\n');
  assert.deepEqual((await repo.merge({ ...pick, resolutions })).dirty, ['README.md']);
  assert.equal(await read('README.md'), '쓰는 중\n');
  await put('README.md', '제목 A\n\n본문\n\n끝\n');
  const done = await repo.merge({ ...pick, resolutions });
  assert.equal(await read('README.md'), '제목 A와 B\n\n본문\n\n끝 B\n');
  assert.equal(await read('new.txt'), '새 파일\n');
  assert.deepEqual(moved.at(-1), ['README.md', 'new.txt']);
  const state = await repo.state();
  assert.deepEqual(state.commits[0].parents, [plan.ours, plan.theirs]);
  assert.equal(state.commits[0].id, done.commit);
  assert.deepEqual(state.merges, [{ branch: 'side', files: 0, conflicts: 0 }]);
  await assert.rejects(repo.merge({ ...pick, resolutions }), { code: 'CONFLICT' });
});

test('한쪽이 지운 파일과 글이 아닌 파일은 어느 쪽을 쓸지 고른다', async (t) => {
  const { repo, put, read } = await start(t, { 'gone.txt': '1\n', 'pic.bin': '\0a' });
  const { id } = await repo.createTree({ branch: 'side' });
  await rm(join(repo.path(id), 'gone.txt'));
  await put('pic.bin', '\0side', id);
  await repo.commit({ tree: id, message: '옆', paths: ['gone.txt', 'pic.bin'] });
  await put('gone.txt', '2\n');
  await put('pic.bin', '\0main');
  await repo.commit({ tree: 'main', message: '앞', paths: ['gone.txt', 'pic.bin'] });
  const plan = await repo.mergePlan('side');
  assert.deepEqual(plan.files.map(({ path, kind }) => [path, kind]), [['gone.txt', 'deleted'], ['pic.bin', 'binary']]);
  await repo.merge({ ...plan, resolutions: { 'gone.txt': { side: 'theirs' }, 'pic.bin': { side: 'theirs' } } });
  await assert.rejects(read('gone.txt'));
  assert.equal(await read('pic.bin'), '\0side');
});

test('보관한 묶음과 파일만으로 브랜치, 워크트리, 커밋하지 않은 변경을 되살린다', async (t) => {
  const { repo, put, base, directory } = await start(t);
  const { id } = await repo.createTree({ branch: 'side' });
  await put('s.txt', '커밋\n', id);
  await repo.commit({ tree: id, message: '옆', paths: ['s.txt'] });
  await put('s.txt', '커밋\n저장 안 함\n', id);
  await repo.createBranch({ tree: 'main', branch: 'work' });
  await put('src/a.js', '고치는 중\n');
  assert.equal(await repo.save(), true);
  assert.equal(await repo.save(), false, '바뀐 것이 없으면 다시 쓰지 않는다');
  const before = await repo.state();
  // 새 컨테이너: .git과 다른 워크트리는 없고 저장본의 파일만 있다.
  const next = join(base, 'next/workspace');
  await cp(directory, next, { recursive: true, filter: (path) => !path.endsWith('/.git') });
  const again = new Repository({ directory: next, trees: join(base, 'next/worktrees'), env });
  await again.open();
  const after = await again.state();
  assert.deepEqual(after.trees, before.trees);
  assert.deepEqual(after.commits, before.commits);
  assert.deepEqual(after.branches, before.branches);
  assert.equal(await readFile(join(again.path(id), 's.txt'), 'utf8'), '커밋\n저장 안 함\n');
});

test('제출할 때는 main의 파일로 맞추고 이력에는 main만 남긴다', async (t) => {
  const { repo, put, read, base, directory } = await start(t);
  await repo.createBranch({ tree: 'main', branch: 'work' });
  await put('src/a.js', '합치지 않은 일\n');
  await put('extra.txt', '합치지 않은 파일\n');
  await repo.commit({ tree: 'main', message: '일', paths: ['src/a.js'] });
  await repo.finalize();
  assert.equal(await read('src/a.js'), 'a\n');
  await assert.rejects(read('extra.txt'));
  const check = join(base, 'check');
  await runGit(['clone', '-q', '-b', 'main', join(directory, '.sphinx/repository.bundle'), check], { cwd: base, env });
  const { text } = await runGit(['branch', '-r'], { cwd: check, env });
  assert.deepEqual(text.trim().split('\n').map((line) => line.trim()).filter((line) => !line.includes('->')), ['origin/main']);
});

test('main을 다른 워크트리에서 꺼냈으면 거기의 커밋하지 않은 파일까지 제출한다', async (t) => {
  const { repo, put, read } = await start(t);
  const { id } = await repo.createTree({ branch: 'side' });
  await repo.createBranch({ tree: 'main', branch: 'work' });
  await repo.switchBranch({ tree: id, branch: 'main' });
  await put('late.txt', '커밋 전\n', id);
  await put('work.txt', '다른 브랜치\n');
  await repo.finalize();
  assert.equal(await read('late.txt'), '커밋 전\n');
  await assert.rejects(read('work.txt'));
});

test('쓸 수 없는 브랜치 이름과 경로를 막는다', async (t) => {
  for (const good of ['work-1', 'feature/a.b', '기능/알림']) assert.ok(validBranch(good), good);
  for (const bad of ['-x', 'a..b', 'a b', '/a', 'a/', 'HEAD', 'a.lock', 'a~1', '../a', 'x'.repeat(61), 1]) assert.ok(!validBranch(bad), String(bad));
  const { repo } = await start(t);
  for (const bad of ['../x', '.', '/etc', 'a/b']) assert.throws(() => repo.path(bad), { code: 'TREE' });
  assert.deepEqual(parseConflicts('a\n<<<<<<< 글에 있던 표시\n'), [{ lines: ['a', '<<<<<<< 글에 있던 표시'] }]);
});

test('제출할 main에서 처음 받은 뒤 달라진 파일을 알려 준다', async (t) => {
  const { repo, put } = await start(t);
  assert.deepEqual((await repo.state()).main, { touched: [] });
  await put('src/a.js', 'x\n');
  assert.deepEqual((await repo.state()).main, { touched: ['src/a.js'] });
  await repo.commit({ tree: 'main', message: '고침', paths: ['src/a.js'] });
  await repo.createBranch({ tree: 'main', branch: 'side' });
  await put('b.txt', 'b\n');
  // 어느 워크트리도 main을 꺼내지 않았다. 옆 브랜치의 파일은 제출물이 아니다.
  assert.deepEqual((await repo.state()).main, { touched: ['src/a.js'], files: ['README.md', 'src/a.js'] });
});
