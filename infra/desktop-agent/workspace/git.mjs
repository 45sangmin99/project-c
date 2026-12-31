// 화면의 워크트리, 브랜치, 커밋, 합치기를 맡는다. Runner는 root이지만 Git은 늘 응시자의 계정으로 돌린다.
// 저장소의 훅, 필터, 별칭은 응시자와 AI가 바꿀 수 있으므로 root로 실행되면 안 된다.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { access, chmod, chown, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { failure } from './local-link.mjs';

export const mainTree = 'main';
const mainBranch = 'main';
const bundle = '.sphinx/repository.bundle';
const stateRef = 'refs/sphinx/state';
const treeRef = (id) => 'refs/sphinx/trees/' + id;
const maxTrees = 6;
const maxBranches = 40;
const maxCommits = 200;
const maxText = 2 * 1024 * 1024;
const maxOutput = 64 * 1024 * 1024;
const markerSize = 41;
// 저장본과 제출에서 빠지는 이름이다. 커밋 목록에 보이면 제출되는 줄 안다. privacy.mjs의 목록과 맞춘다.
const ignored = [
  '.sphinx/', '.sphinx-*', 'node_modules', '.cache', '__pycache__', '*.pyc', '.venv', 'venv', 'dist', 'build', 'target',
  'coverage', '.next', '.DS_Store', 'Thumbs.db', '.env', '.env.*', '.env-*', '.envrc', '.local', '.config', '.npmrc',
  '*.key', '*.pem',
];
const name = /^[\p{L}\p{N}_][\p{L}\p{N}_-]*(?:[./][\p{L}\p{N}_-]+)*$/u;

/** Git이 받는 이름 가운데 화면과 폴더 이름으로도 쓸 수 있는 것만 받는다. */
export function validBranch(branch) {
  return typeof branch === 'string' && branch.length <= 60 && name.test(branch) && !branch.endsWith('.lock') && branch !== 'HEAD';
}

export function runGit(args, { cwd, env = {}, uid, gid, input, allow = [0], timeout = 30_000 }) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', [
      // 화면이 부르는 Git은 저장소에 심은 프로그램을 실행하지 않는다.
      '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'core.pager=cat', '-c', 'core.editor=true',
      '-c', 'commit.gpgSign=false', '-c', 'protocol.allow=never', '-c', 'protocol.file.allow=always',
      '-c', 'core.sharedRepository=group', ...args,
    ], {
      cwd, uid, gid, stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_TERMINAL_PROMPT: '0', GIT_LITERAL_PATHSPECS: '1', LC_ALL: 'C.UTF-8' },
    });
    const out = [], err = [];
    let size = 0;
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
    child.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxOutput) child.kill('SIGKILL');
      else out.push(chunk);
    });
    child.stderr.on('data', (chunk) => err.length < 64 && err.push(chunk));
    child.stdin.on('error', () => undefined);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const result = { code, data: Buffer.concat(out), error: Buffer.concat(err).toString() };
      result.text = result.data.toString();
      if (allow.includes(code)) resolve(result);
      else reject(Object.assign(failure('GIT'), { detail: result.error, exit: code }));
    });
    child.stdin.end(input);
  });
}

/** 줄 하나의 충돌 표시를 화면이 고를 수 있는 조각으로 바꾼다. */
export function parseConflicts(text) {
  const mark = (sign) => sign.repeat(markerSize);
  const parts = [];
  const plain = () => (parts.at(-1)?.lines ? parts.at(-1) : (parts.push({ lines: [] }), parts.at(-1))).lines;
  let conflict = null, side = null;
  for (const line of text.replace(/\n$/, '').split('\n')) {
    if (line.startsWith(mark('<'))) { conflict = { ours: [], base: [], theirs: [] }; side = 'ours'; }
    else if (conflict && line.startsWith(mark('|'))) side = 'base';
    else if (conflict && line.startsWith(mark('='))) side = 'theirs';
    else if (conflict && line.startsWith(mark('>'))) { parts.push(conflict); conflict = null; }
    else if (conflict) conflict[side].push(line);
    else plain().push(line);
  }
  return parts;
}

export class Repository {
  chain = Promise.resolve();
  ready = false;
  plans = new Map();

  /**
   * directory는 제출하는 폴더이고 trees는 다른 워크트리를 두는 곳이다.
   * onChange(경로들, 실행)는 제출하는 폴더의 파일을 바꾸는 일을 감싸, 누가 바꿨는지 기록에 잇는다.
   */
  constructor({ directory, trees, env, uid, gid, onChange = (_paths, run) => run() }) {
    Object.assign(this, { directory, trees, env, uid, gid, onChange });
  }

  git(args, { tree = mainTree, cwd, env, ...options } = {}) {
    return runGit(args, {
      cwd: cwd ?? this.path(tree), uid: this.uid, gid: this.gid, env: { ...this.env, ...env }, ...options,
    });
  }
  path(tree) {
    if (tree === mainTree) return this.directory;
    if (typeof tree !== 'string' || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,60}$/u.test(tree)) throw failure('TREE');
    return join(this.trees, tree);
  }
  /** 저장소를 바꾸거나 읽는 일을 차례로 한다. index.lock이 겹쳐 실패하지 않는다. */
  run(work) {
    const job = this.chain.then(work);
    this.chain = job.catch(() => undefined);
    return job;
  }

  async exists(path) {
    return access(path).then(() => true, () => false);
  }

  /** 저장소를 연다. 보관한 묶음이 있으면 되살리고, 없으면 받은 파일로 첫 커밋을 만든다. */
  open() {
    return this.run(async () => {
      if (this.ready) return;
      await mkdir(this.trees, { recursive: true });
      if (this.uid !== undefined) {
        await chown(this.trees, 0, this.gid);
        await chmod(this.trees, 0o2770);
      }
      if (!(await this.exists(join(this.directory, '.git')))) {
        await this.git(['init', '-q', '-b', mainBranch]);
        await this.exclude();
        if (await this.exists(join(this.directory, bundle))) await this.restore();
        else {
          await this.git(['add', '-A']);
          await this.git(['commit', '-q', '--allow-empty', '-m', '시작 파일']);
        }
      } else await this.exclude();
      this.ready = true;
    });
  }
  async exclude() {
    await this.git(['config', 'core.sharedRepository', 'group']);
    // 파일을 root로 쓰면 응시자가 고칠 수 없으므로 Git의 표준 입력으로 넘겨 응시자의 계정으로 쓴다.
    await new Promise((resolve, reject) => {
      const child = spawn('sh', ['-c', 'mkdir -p .git/info && cat > .git/info/exclude'], {
        cwd: this.directory, uid: this.uid, gid: this.gid, env: this.env, stdio: ['pipe', 'ignore', 'ignore'],
      });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(failure('GIT'))));
      child.stdin.end(ignored.join('\n') + '\n');
    });
  }

  /* ---------- 지금 상태 ---------- */

  async listTrees() {
    const { text } = await this.git(['worktree', 'list', '--porcelain', '-z']);
    const found = [];
    for (const block of text.split('\0\0')) {
      const fields = Object.fromEntries(block.split('\0').filter(Boolean).map((line) => {
        const at = line.indexOf(' ');
        return at < 0 ? [line, ''] : [line.slice(0, at), line.slice(at + 1)];
      }));
      if (!fields.worktree || 'prunable' in fields || 'bare' in fields) continue;
      const isMain = !found.length;
      // 응시자가 터미널에서 다른 곳에 만든 워크트리는 화면에서 다루지 않는다.
      if (!isMain && basename(dirname(fields.worktree)) !== basename(this.trees)) continue;
      found.push({
        id: isMain ? mainTree : basename(fields.worktree), head: fields.HEAD,
        branch: fields.branch?.replace('refs/heads/', '') ?? null,
      });
    }
    return found;
  }

  /** 추적하지 않는 파일까지 담은 별도 색인이다. 응시자가 git add로 골라 둔 것은 건드리지 않는다. */
  async shadow(tree) {
    this.shadows ??= new Map();
    if (!this.shadows.has(tree)) {
      const { text } = await this.git(['rev-parse', '--absolute-git-dir'], { tree });
      this.shadows.set(tree, join(text.trim(), 'sphinx.index'));
    }
    const env = { GIT_INDEX_FILE: this.shadows.get(tree) };
    await this.git(['add', '-A', '--ignore-errors'], { tree, env, allow: [0, 1, 128] });
    return env;
  }

  parseChanges(text) {
    const fields = text.split('\0');
    const files = new Map();
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].startsWith(':')) {
        const status = fields[i].split(' ').at(-1)[0];
        files.set(fields[++i], { kind: { A: 'added', D: 'deleted' }[status] ?? 'modified' });
      } else if (fields[i].includes('\t')) {
        const [added, removed, ...path] = fields[i].split('\t');
        const file = files.get(path.join('\t'));
        if (file) Object.assign(file, added === '-' ? { isBinary: true } : { added: Number(added), removed: Number(removed) });
      }
    }
    return [...files].map(([path, file]) => ({ path, ...file })).slice(0, 2000);
  }
  async changes(tree, from = 'HEAD') {
    const env = await this.shadow(tree);
    const { text } = await this.git(['diff', '--cached', '--raw', '--numstat', '--no-renames', '--no-ext-diff', '--no-textconv', '-z', from], { tree, env });
    return this.parseChanges(text);
  }

  async refs() {
    const { text } = await this.git(['for-each-ref', '--format=%(refname:short)%00%(objectname)', 'refs/heads']);
    return text.split('\n').filter(Boolean).map((line) => line.split('\0')).map(([branch, tip]) => ({ name: branch, tip }));
  }

  /** 제출할 main의 파일이 처음 받은 것에서 달라졌는지. 어느 워크트리에서도 꺼내지 않았으면 파일 목록도 함께 준다. */
  async submission(tip, holder) {
    const content = holder?.stamp ?? tip;
    const root = (await this.git(['rev-list', '--max-parents=0', '--date-order', tip])).text.trim().split('\n').at(-1);
    const paths = ({ text }) => text.split('\0').filter(Boolean).slice(0, 2000);
    return {
      touched: paths(await this.git(['diff-tree', '-r', '--name-only', '--no-renames', '-z', root, content])),
      ...(holder ? {} : { files: paths(await this.git(['ls-tree', '-r', '--name-only', '-z', tip])) }),
    };
  }

  state() {
    return this.run(async () => {
      const [trees, branches] = [await this.listTrees(), await this.refs()];
      const main = branches.find((branch) => branch.name === mainBranch);
      const { text } = branches.length ? await this.git([
        'log', '--branches', '--date-order', '-n', String(maxCommits), '--format=%H%x1f%P%x1f%an%x1f%at%x1f%s%x1e',
      ]) : { text: '' };
      const commits = text.split('\x1e').map((line) => line.trim()).filter(Boolean).map((line) => {
        const [id, parents, author, at, message] = line.split('\x1f');
        return { id, parents: parents.split(' ').filter(Boolean), author, at: Number(at) * 1000, message };
      });
      const result = [];
      for (const tree of trees) {
        const changes = await this.changes(tree.id);
        const isAway = main && tree.branch !== mainBranch;
        const base = isAway ? (await this.git(['merge-base', main.tip, tree.head], { allow: [0, 1] })).text.trim() : '';
        // 파일 내용이 조금이라도 달라지면 바뀌는 값이다. 화면은 이것을 보고 파일을 다시 읽는다.
        const { text: stamp } = await this.git(['write-tree'], { tree: tree.id, env: await this.shadow(tree.id) });
        result.push({ ...tree, stamp: stamp.trim(), changes, ...(base ? { fromMain: await this.changes(tree.id, base) } : {}) });
      }
      const merges = [];
      for (const branch of branches) {
        if (!main || branch.name === mainBranch) continue;
        const plan = await this.plan(branch.name).catch(() => null);
        if (plan) merges.push({
          branch: branch.name, files: plan.paths.length,
          conflicts: plan.files.reduce((sum, file) => sum + (file.parts ? file.parts.filter((part) => part.ours).length : 1), 0),
        });
      }
      const submission = main ? await this.submission(main.tip, result.find((tree) => tree.branch === mainBranch)) : undefined;
      return { trees: result, branches, commits, merges, ...(submission ? { main: submission } : {}) };
    });
  }

  async requireTree(id) {
    const tree = (await this.listTrees()).find((item) => item.id === id);
    if (!tree) throw failure('TREE');
    return tree;
  }

  /** 어느 시점의 파일 내용. 없으면 null이고, 글이 아니거나 크면 표시만 남긴다. */
  async blob(revision, path) {
    const spec = revision + ':' + path;
    const size = await this.git(['cat-file', '-s', spec], { allow: [0, 128] });
    if (size.code) return { text: null };
    if (Number(size.text) > maxText) return { text: null, isLarge: true };
    const { data } = await this.git(['cat-file', 'blob', spec]);
    return data.includes(0) ? { text: null, isBinary: true } : { text: data.toString() };
  }

  /** from은 head(커밋 전), main(main과 비교), 또는 커밋 번호다. */
  diff({ tree, path, from }) {
    return this.run(async () => {
      if (from !== 'head' && from !== 'main') {
        if (!/^[a-f0-9]{40}$/.test(from)) throw failure('INPUT');
        const [before, after] = [await this.blob(from + '^', path), await this.blob(from, path)];
        return { before, after };
      }
      const { head } = await this.requireTree(tree);
      const base = from === 'main'
        ? (await this.git(['merge-base', mainBranch, head])).text.trim() : head;
      const env = await this.shadow(tree);
      const { text } = await this.git(['ls-files', '-s', '-z', '--', path], { tree, env });
      const object = /^\d+ ([a-f0-9]{40}) 0\t/.exec(text)?.[1];
      let after = { text: null };
      if (object) {
        const size = Number((await this.git(['cat-file', '-s', object])).text);
        const data = size > maxText ? null : (await this.git(['cat-file', 'blob', object])).data;
        after = !data ? { text: null, isLarge: true } : data.includes(0) ? { text: null, isBinary: true } : { text: data.toString() };
      }
      return { before: await this.blob(base, path), after };
    });
  }

  /** 커밋 하나가 바꾼 파일. 합친 커밋은 합치기 전의 main과 견준다. */
  show(commit) {
    return this.run(async () => {
      if (!/^[a-f0-9]{40}$/.test(commit)) throw failure('INPUT');
      const { text: parents } = await this.git(['rev-list', '--parents', '-n', '1', commit]);
      const [, parent] = parents.trim().split(' ');
      const { text } = await this.git([
        'diff-tree', '-r', '--raw', '--numstat', '--no-renames', '--no-ext-diff', '--no-textconv', '-z',
        ...(parent ? [parent, commit] : ['--root', '--no-commit-id', commit]),
      ]);
      return this.parseChanges(text);
    });
  }

  /* ---------- 바꾸기 ---------- */

  commit({ tree, message, paths }) {
    return this.run(async () => {
      const { branch } = await this.requireTree(tree);
      if (!branch) throw failure('DETACHED');
      const changed = new Map((await this.changes(tree)).map((file) => [file.path, file]));
      const picked = paths.filter((path) => changed.has(path));
      if (!picked.length) throw failure('NOTHING');
      const input = picked.join('\0');
      const list = ['--pathspec-from-file=-', '--pathspec-file-nul'];
      await this.git(['add', '-A', ...list], { tree, input });
      await this.git(['commit', '-q', '--no-verify', '-m', message, ...list], { tree, input });
      const { text } = await this.git(['rev-parse', 'HEAD'], { tree });
      const sum = (key) => picked.reduce((total, path) => total + (changed.get(path)[key] ?? 0), 0);
      return { commit: text.trim(), branch, files: picked.length, added: sum('added'), removed: sum('removed') };
    });
  }

  createTree({ branch, from = mainBranch }) {
    return this.run(async () => {
      if (!validBranch(branch)) throw failure('NAME');
      const [trees, branches] = [await this.listTrees(), await this.refs()];
      if (trees.length >= maxTrees || branches.length >= maxBranches) throw failure('GIT_LIMIT');
      const id = branch.replaceAll('/', '-');
      if (id === mainTree || branches.some((item) => item.name === branch) || trees.some((item) => item.id === id) || await this.exists(this.path(id)))
        throw failure('EXISTS');
      const start = branches.find((item) => item.name === from)?.tip;
      if (!start) throw failure('INPUT');
      await this.git(['worktree', 'add', '-q', '-b', branch, this.path(id), start]);
      return { id, branch };
    });
  }

  createBranch({ tree, branch }) {
    return this.run(async () => {
      await this.requireTree(tree);
      if (!validBranch(branch)) throw failure('NAME');
      const branches = await this.refs();
      if (branches.some((item) => item.name === branch)) throw failure('EXISTS');
      if (branches.length >= maxBranches) throw failure('GIT_LIMIT');
      await this.git(['switch', '-q', '-c', branch], { tree });
      return { branch };
    });
  }

  /** git switch를 그대로 따른다. 커밋하지 않은 변경은 겹치지 않으면 따라가고, 겹치면 바꾸지 않고 파일을 알려 준다. */
  switchBranch({ tree, branch }) {
    return this.run(async () => {
      const { head } = await this.requireTree(tree);
      const target = (await this.refs()).find((item) => item.name === branch);
      if (!target) throw failure('INPUT');
      const move = async () => {
        const { code, error } = await this.git(['switch', '-q', branch], { tree, allow: [0, 1, 128] });
        if (code === 0) return { branch };
        const clash = error.split('\n').filter((line) => line.startsWith('\t')).map((line) => line.trim());
        if (!clash.length) throw failure(/already (?:used|checked out)/.test(error) ? 'IN_USE' : 'GIT');
        return { branch, clash };
      };
      return tree === mainTree ? this.onChange(await this.pathsBetween(head, target.tip), move) : move();
    });
  }
  async pathsBetween(before, after) {
    const { text } = await this.git(['diff', '--name-only', '--no-renames', '-z', before, after]);
    return text.split('\0').filter(Boolean);
  }

  /**
   * 브랜치를 main에 합치면 어떻게 되는지 미리 계산한다. 작업 폴더는 건드리지 않는다.
   * 한쪽만 고친 곳은 저절로 합치고, 같은 곳을 다르게 고친 곳만 조각으로 돌려준다.
   */
  async plan(branch) {
    const tips = new Map((await this.refs()).map((item) => [item.name, item.tip]));
    const [ours, theirs] = [tips.get(mainBranch), tips.get(branch)];
    if (!ours || !theirs) throw failure('INPUT');
    const known = this.plans.get(branch);
    if (known?.ours === ours && known.theirs === theirs) return known;
    const { text } = await this.git(['merge-tree', '--write-tree', '--no-messages', '-z', ours, theirs], { allow: [0, 1] });
    const [tree, ...entries] = text.split('\0');
    const conflicted = new Map();
    for (const entry of entries) {
      const match = /^(\d+) ([a-f0-9]{40}) ([123])\t(.+)$/s.exec(entry);
      if (!match) continue;
      const [, mode, object, stage, path] = match;
      conflicted.set(path, { ...conflicted.get(path), mode, [stage]: object });
    }
    const files = [];
    for (const [path, stages] of conflicted) files.push(await this.explain(path, stages));
    // main에 이미 들어 있는 브랜치는 합칠 것이 없다.
    const paths = await this.pathsBetween(ours, tree);
    const plan = { branch, ours, theirs, tree, files, paths: [...new Set([...paths, ...conflicted.keys()])].sort() };
    this.plans.set(branch, plan);
    return plan;
  }

  async explain(path, stages) {
    const read = async (object) => (object ? (await this.git(['cat-file', 'blob', object])).data : null);
    const [base, ours, theirs] = [await read(stages[1]), await read(stages[2]), await read(stages[3])];
    const { mode } = stages;
    if ([base, ours, theirs].some((data) => data && (data.includes(0) || data.length > maxText))) return { path, mode, kind: 'binary' };
    // 한쪽이 지운 파일은 줄 단위로 합칠 수 없다. 어느 쪽을 쓸지만 고른다.
    if (!ours || !theirs)
      return { path, mode, kind: 'deleted', ours: ours?.toString() ?? null, theirs: theirs?.toString() ?? null };
    const folder = await mkdtemp(join(tmpdir(), 'sphinx-merge-'));
    try {
      await chmod(folder, 0o755);
      for (const [file, data] of [['ours', ours], ['base', base ?? ''], ['theirs', theirs]])
        await writeFile(join(folder, file), data, { mode: 0o644 });
      const { text } = await this.git([
        'merge-file', '-p', '--diff3', '--marker-size=' + markerSize, 'ours', 'base', 'theirs',
      ], { cwd: folder, allow: Array.from({ length: 128 }, (_, n) => n) });
      return { path, mode, kind: 'text', parts: parseConflicts(text) };
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
  mergePlan(branch) {
    return this.run(async () => {
      const { ours, theirs, files, paths } = await this.plan(branch);
      return { branch, ours, theirs, files, paths };
    });
  }

  /** resolutions는 충돌한 파일마다 { text } 또는 { side }다. 계획을 본 뒤에 어느 쪽이든 바뀌었으면 합치지 않는다. */
  merge({ branch, ours, theirs, resolutions = {} }) {
    return this.run(async () => {
      const plan = await this.plan(branch);
      if (plan.ours !== ours || plan.theirs !== theirs) throw failure('CONFLICT');
      if (!plan.paths.length) throw failure('NOTHING');
      let { tree } = plan;
      if (plan.files.length) {
        const folder = await mkdtemp(join(tmpdir(), 'sphinx-index-'));
        try {
          await chmod(folder, 0o777);
          const env = { GIT_INDEX_FILE: join(folder, 'index') };
          await this.git(['read-tree', tree], { env });
          for (const file of plan.files) {
            const choice = Object.hasOwn(resolutions, file.path) ? resolutions[file.path] : null;
            let object;
            if (typeof choice?.text === 'string' && file.kind === 'text')
              object = (await this.git(['hash-object', '-w', '--stdin'], { input: choice.text })).text.trim();
            else if (['ours', 'theirs'].includes(choice?.side)) {
              const { text } = await this.git(['ls-tree', '-z', choice.side === 'ours' ? ours : theirs, '--', file.path]);
              object = /^\d+ blob ([a-f0-9]{40})\t/.exec(text)?.[1] ?? null;
            } else throw failure('CONFLICT');
            if (object) await this.git(['update-index', '--add', '--cacheinfo', `${file.mode},${object},${file.path}`], { env });
            else await this.git(['update-index', '--force-remove', '--', file.path], { env });
          }
          tree = (await this.git(['write-tree'], { env })).text.trim();
        } finally {
          await rm(folder, { recursive: true, force: true });
        }
      }
      const { text } = await this.git(['commit-tree', tree, '-p', ours, '-p', theirs, '-m', `Merge branch '${branch}'`]);
      const commit = text.trim();
      const holder = (await this.listTrees()).find((item) => item.branch === mainBranch);
      const move = async () => {
        if (!holder) {
          await this.git(['update-ref', 'refs/heads/' + mainBranch, commit, ours]);
          return {};
        }
        // main을 꺼내 둔 폴더의 커밋하지 않은 파일을 덮게 되면 Git이 합치지 않고 알려 준다.
        const { code, error } = await this.git(['merge', '-q', '--ff-only', commit], { tree: holder.id, allow: [0, 1, 128] });
        if (code === 0) return {};
        const dirty = error.split('\n').filter((line) => line.startsWith('\t')).map((line) => line.trim());
        if (!dirty.length) throw failure('GIT');
        return { dirty };
      };
      const result = holder?.id === mainTree ? await this.onChange(await this.pathsBetween(ours, commit), move) : await move();
      return { branch, commit, files: plan.paths.length, conflicts: plan.files.length, ...result };
    });
  }

  /* ---------- 보관과 제출 ---------- */

  /**
   * 저장소를 파일 하나로 묶어 작업 폴더에 둔다. 저장본에는 .git이 들어가지 않으므로 이 묶음으로 되살린다.
   * 다른 워크트리의 커밋하지 않은 파일은 숨긴 ref에 담는다. 바뀐 것이 없으면 다시 쓰지 않는다.
   */
  save() {
    return this.run(async () => {
      if (!this.ready) return false;
      const trees = await this.listTrees();
      const kept = [];
      for (const tree of trees) {
        if (tree.id === mainTree) { kept.push({ id: tree.id, branch: tree.branch, head: tree.head }); continue; }
        const env = await this.shadow(tree.id);
        const { text } = await this.git(['write-tree'], { tree: tree.id, env });
        kept.push({ id: tree.id, branch: tree.branch, head: tree.head, files: text.trim() });
      }
      const refs = await this.refs();
      const signature = createHash('sha256').update(JSON.stringify([kept, refs])).digest('hex');
      if (signature === this.saved && await this.exists(join(this.directory, bundle))) return false;
      const make = async (tree, message, parents = []) =>
        (await this.git(['commit-tree', tree, ...parents.flatMap((id) => ['-p', id]), '-m', message])).text.trim();
      for (const tree of kept) if (tree.files) {
        await this.git(['update-ref', treeRef(tree.id), await make(tree.files, 'worktree', [tree.head])]);
      }
      const empty = (await this.git(['hash-object', '-w', '-t', 'tree', '--stdin'], { input: '' })).text.trim();
      await this.git(['update-ref', stateRef, await make(empty, JSON.stringify(kept))]);
      await this.writeBundle(['--all']);
      this.saved = signature;
      return true;
    });
  }
  async writeBundle(refs) {
    const folder = dirname(join(this.directory, bundle));
    await new Promise((resolve, reject) => {
      const child = spawn('mkdir', ['-p', folder], { uid: this.uid, gid: this.gid, env: this.env, stdio: 'ignore' });
      child.on('error', reject);
      child.on('close', resolve);
    });
    // 다 쓴 다음에 이름을 바꾼다. 저장 중인 검사가 반쯤 쓴 묶음을 읽지 않는다.
    const next = join(folder, 'next.bundle');
    await this.git(['bundle', 'create', '-q', next, ...refs]);
    await new Promise((resolve, reject) => {
      const child = spawn('mv', ['-f', next, join(this.directory, bundle)], { uid: this.uid, gid: this.gid, env: this.env, stdio: 'ignore' });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(failure('GIT'))));
    });
  }

  /** 새 컨테이너에서 묶음을 풀어 브랜치와 워크트리를 되살린다. 작업 폴더의 파일은 저장본에서 이미 풀려 있다. */
  async restore() {
    const file = join(this.directory, bundle);
    await this.git(['fetch', '-q', '--update-head-ok', '--no-tags', file, '+refs/*:refs/*']);
    const { text } = await this.git(['log', '-1', '--format=%B', stateRef]);
    const trees = JSON.parse(text);
    const attach = async (tree, id) => {
      if (tree.branch) await this.git(['symbolic-ref', 'HEAD', 'refs/heads/' + tree.branch], { tree: id });
      else await this.git(['update-ref', '--no-deref', 'HEAD', tree.head], { tree: id });
    };
    for (const tree of trees) {
      if (tree.id === mainTree) {
        await attach(tree, mainTree);
        await this.git(['reset', '-q']);
        continue;
      }
      await this.git(['worktree', 'add', '-q', '--detach', this.path(tree.id), treeRef(tree.id)]);
      await attach(tree, tree.id);
      await this.git(['reset', '-q'], { tree: tree.id });
    }
  }

  /**
   * 제출할 폴더를 main으로 맞춘다. main을 꺼낸 워크트리가 있으면 커밋하지 않은 파일까지 그대로 옮긴다.
   * 제출본의 이력에는 main만 남긴다.
   */
  finalize() {
    return this.run(async () => {
      if (!this.ready) return;
      const trees = await this.listTrees();
      for (const { id } of trees) {
        // 강제로 끝낸 Git이 남긴 잠금이다. 이때는 다른 Git이 돌지 않는다.
        const { text } = await this.git(['rev-parse', '--absolute-git-dir'], { tree: id });
        for (const lock of ['index.lock', 'HEAD.lock', 'sphinx.index.lock']) await rm(join(text.trim(), lock), { force: true });
      }
      if (trees[0].branch !== mainBranch) {
        const holder = trees.find((tree) => tree.branch === mainBranch);
        let tree = mainBranch + '^{tree}';
        if (holder) tree = (await this.git(['write-tree'], { tree: holder.id, env: await this.shadow(holder.id) })).text.trim();
        await this.git(['add', '-A']);
        await this.git(['read-tree', '--reset', '-u', tree]);
      }
      await this.writeBundle([mainBranch]);
    });
  }
}
