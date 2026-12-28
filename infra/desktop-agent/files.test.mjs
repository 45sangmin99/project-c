import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import {
  chmodSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createFilesHandler } from './files.mjs';
import { createGateway } from './gateway.mjs';

const claims = {
  owner: randomBytes(32).toString('hex'),
  key: randomBytes(32).toString('base64url'),
  site: 'https://sphinx.invalid',
};
const problem = randomUUID();
const files = [
  { name: 'src/solve.py', text: '# 시작\n', editable: true },
  { name: 'data/source.csv', text: 'sample', editable: false },
  { name: 'notes.txt', text: '', editable: true },
];
const seed = { action: 'seed', problem, files };
const read = { action: 'read', problem };
const finish = { action: 'finish', problem };

function ticket(request, overrides = {}, key = claims.key) {
  const encoded = Buffer.from(
    JSON.stringify({
      v: 1,
      sub: claims.owner,
      aud: 'files',
      jti: randomUUID(),
      exp: Math.floor(Date.now() / 1000) + 40,
      digest: createHash('sha256')
        .update(JSON.stringify(request))
        .digest('hex'),
      ...overrides,
    }),
  ).toString('base64url');
  return (
    'Bearer ' +
    encoded +
    '.' +
    createHmac('sha256', key).update(encoded).digest('base64url')
  );
}

async function fixture(t) {
  const workspace = mkdtempSync('./.files-');
  chmodSync(workspace, 0o750);
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  const config = { ...claims, workspace };
  const gateway = createGateway({
    ...config,
    files: createFilesHandler(config),
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  t.after(() => gateway.close());
  const url = 'http://127.0.0.1:' + gateway.address().port + '/files';
  async function request(
    payload,
    auth = ticket(payload),
    origin = claims.site,
  ) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Origin: origin,
        Authorization: auth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const text = await response.text();
    return { status: response.status, data: text ? JSON.parse(text) : null };
  }
  const path = join(workspace, problem);
  return { request, workspace, path };
}

test('file handler rejects a workspace root writable by the shared group', (t) => {
  const workspace = mkdtempSync('./.files-');
  t.after(() => rmSync(workspace, { recursive: true, force: true }));
  chmodSync(workspace, 0o770);
  assert.throws(() => createFilesHandler({ ...claims, workspace }));
});

test('seed, edit, reconnect, collect and finish preserve ownership and private metadata', async (t) => {
  const { request, workspace, path } = await fixture(t);
  assert.equal((await request(seed)).status, 200);
  for (const [item, mode] of [
    [workspace, 0o750],
    [path, 0o2770],
    [join(path, 'src'), 0o2770],
    [join(path, 'src/solve.py'), 0o660],
    [join(path, 'data/source.csv'), 0o440],
    [path + '.readonly', 0o600],
    [join(workspace, '.files-used'), 0o700],
  ]) {
    const stat = lstatSync(item);
    assert.equal(stat.uid, process.getuid());
    assert.equal(stat.gid, lstatSync(workspace).gid);
    assert.equal(stat.mode & 0o7777, mode);
  }
  assert.equal(readFileSync(join(path, 'data/source.csv'), 'utf8'), 'sample');
  writeFileSync(join(path, 'src/solve.py'), 'print("답안")\n');
  writeFileSync(join(path, 'answer.md'), '수정됨');
  assert.equal((await request(seed)).status, 200);
  assert.equal(
    readFileSync(join(path, 'src/solve.py'), 'utf8'),
    'print("답안")\n',
  );
  const result = await request(read);
  assert.equal(result.status, 200);
  assert.deepEqual(
    Object.fromEntries(result.data.files.map(({ name, text }) => [name, text])),
    {
      'answer.md': '수정됨',
      'src/solve.py': 'print("답안")\n',
      'notes.txt': '',
    },
  );
  assert.equal((await request(finish)).status, 200);
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(path + '.readonly'), false);
  assert.notEqual((await request(read)).status, 200);
  assert.equal((await request(finish)).status, 200);
});

test('file tickets bind origin, owner, audience, digest and one-time ID', async (t) => {
  const { request, path } = await fixture(t);
  const valid = ticket(seed);
  assert.equal((await request(seed, valid, 'https://bad.invalid')).status, 403);
  for (const auth of [
    '',
    ticket(seed, {}, 'wrong'),
    ticket(seed, { sub: 'b'.repeat(64) }),
    ticket(seed, { v: 2 }),
    ticket(seed, { aud: 'terminal' }),
    ticket(seed, { jti: '../' }),
    ticket(seed, { exp: 0 }),
    ticket(seed, { exp: Math.floor(Date.now() / 1000) + 80 }),
    ticket(finish),
  ]) {
    assert.notEqual((await request(seed, auth)).status, 200);
  }
  assert.equal(existsSync(path), false);
  assert.equal((await request(seed, valid)).status, 200);
  assert.notEqual((await request(seed, valid)).status, 200);
  assert.notEqual((await request(finish, ticket(read))).status, 200);
  assert.equal(existsSync(path), true);
});

test('staged seeds are all-or-nothing for traversal, hidden paths and duplicates', async (t) => {
  const { request, path, workspace } = await fixture(t);
  for (const name of [
    '../escape',
    'nested/../../escape',
    '/absolute',
    'nested\\escape',
    'src//x',
    'src/solve.py',
    '.env',
    '.git/config',
    '.ssh/id_ed25519',
    'bad\0name',
    'auth.json',
  ]) {
    const payload = {
      ...seed,
      files: [...files, { name, text: 'x', editable: true }],
    };
    assert.notEqual((await request(payload)).status, 200);
    assert.equal(existsSync(path), false);
    assert.equal(existsSync(path + '.readonly'), false);
    assert.equal(
      readdirSync(workspace).some((entry) => entry.startsWith('.staging-')),
      false,
    );
  }
  assert.notEqual(
    (await request({ ...finish, problem: '../escape' })).status,
    200,
  );
  assert.equal(existsSync(join(workspace, 'escape')), false);
});

test('hidden credentials and dependencies are excluded during collection', async (t) => {
  const { request, path } = await fixture(t);
  assert.equal((await request(seed)).status, 200);
  for (const name of [
    '.env',
    '.env.local',
    'auth.json',
    'credentials.json',
    'local.pem',
    'src/file.key',
  ]) {
    writeFileSync(join(path, name), 'do not collect');
  }
  for (const directory of ['.codex', 'node_modules', '.git']) {
    mkdirSync(join(path, directory));
    writeFileSync(join(path, directory, 'value.txt'), 'do not collect');
  }
  const response = await request(read);
  assert.equal(response.status, 200);
  assert.deepEqual(response.data.files.map((file) => file.name).sort(), [
    'notes.txt',
    'src/solve.py',
  ]);
});

test('symlinks, hard links and binary files fail closed without erasing the answer', async (t) => {
  const { request, path } = await fixture(t);
  assert.equal((await request(seed)).status, 200);
  const link = join(path, 'src/unsafe');
  for (const add of [
    () => symlinkSync('../../' + problem + '.readonly', link),
    () => symlinkSync('..', link),
    () => linkSync(join(path, 'notes.txt'), link),
    () => writeFileSync(link, Buffer.from([0x00, 0x41])),
    () => writeFileSync(link, Buffer.from([0xc0, 0xff])),
  ]) {
    add();
    assert.notEqual((await request(read)).status, 200);
    assert.equal(existsSync(path), true);
    rmSync(link);
  }
  assert.equal((await request(read)).status, 200);
});
