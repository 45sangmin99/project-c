import {
  createHash,
  createHmac,
  timingSafeEqual,
  randomUUID,
} from 'node:crypto';
import {
  constants,
  closeSync,
  chmodSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

const LIMIT = 1536 * 1024;
const UUID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const utf8 = new TextDecoder('utf8', { fatal: true, ignoreBOM: true });

function check(valid) {
  if (!valid) throw new Error('Invalid workspace request');
}

function safe(name) {
  return (
    typeof name === 'string' &&
    name.length <= 400 &&
    name.split('/').length <= 16 &&
    name
      .split('/')
      .every(
        (part) =>
          part &&
          Buffer.byteLength(part) <= 255 &&
          !/[\\\x00-\x1f\x7f:]/.test(part) &&
          (!part.startsWith('.') || part === '.env.example') &&
          !/^(node_modules|__pycache__|__proto__|prototype|constructor|credentials(\..*)?|auth\.json|id_rsa|id_ed25519|.*\.(pem|p12|pfx|key))$/i.test(
            part,
          ),
      )
  );
}

// The staging parent stays private until every file and its permissions are in place.
function seed(root, path, files) {
  check(Array.isArray(files) && files.length > 0 && files.length <= 300);
  if (existsSync(path)) return; // reconnects never overwrite CLI edits
  const stage = join(root, '.staging-' + randomUUID());
  const readOnly = [];
  mkdirSync(stage, { mode: 0o700 });
  try {
    for (const { name, text, editable } of files) {
      check(
        safe(name) &&
          typeof text === 'string' &&
          !text.includes('\0') &&
          typeof editable === 'boolean',
      );
      const target = join(stage, name);
      mkdirSync(dirname(target), { recursive: true, mode: 0o770 });
      for (let p = dirname(target); p !== stage; p = dirname(p))
        chmodSync(p, 0o2770);
      writeFileSync(target, text, { flag: 'wx', mode: 0o600 });
      chmodSync(target, editable ? 0o660 : 0o440);
      if (!editable) readOnly.push(name);
    }
    writeFileSync(path + '.readonly', JSON.stringify(readOnly), {
      mode: 0o600,
    });
    renameSync(stage, path);
    chmodSync(path, 0o2770);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

// Pin each directory by fd while descending. Never follow a replacement link,
// block on a FIFO, or read a hard-linked file. Only Linux runs the remote agent.
function collect(path) {
  const exclude = new Set(JSON.parse(readFileSync(path + '.readonly', 'utf8')));
  const files = [];
  let count = 0;
  let budget = LIMIT;
  function visit(parent, prefix) {
    const fd = openSync(
      parent,
      constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_RDONLY,
    );
    try {
      const dir = process.platform === 'linux' ? '/proc/self/fd/' + fd : parent;
      for (const leaf of readdirSync(dir)) {
        check(++count <= 1000);
        const name = prefix + leaf;
        if (!safe(name) || exclude.has(name)) continue;
        const child = join(dir, leaf);
        const stat = lstatSync(child);
        if (stat.isDirectory()) {
          visit(child, name + '/');
          continue;
        }
        check(stat.isFile() && stat.nlink === 1);
        const file = openSync(
          child,
          constants.O_NOFOLLOW | constants.O_NONBLOCK | constants.O_RDONLY,
        );
        try {
          const before = fstatSync(file);
          check(
            before.isFile() &&
              before.nlink === 1 &&
              before.size <= budget &&
              files.length < 300,
          );
          const data = Buffer.alloc(before.size);
          check(readSync(file, data) === data.length && !data.includes(0));
          const after = fstatSync(file);
          check(
            after.ctimeMs === before.ctimeMs &&
              after.size === before.size &&
              after.nlink === 1,
          );
          budget -= data.length;
          files.push({ name, text: utf8.decode(data) });
        } finally {
          closeSync(file);
        }
      }
    } finally {
      closeSync(fd);
    }
  }
  visit(path, '');
  return files;
}

export function createFilesHandler({ owner, key, site, workspace }) {
  const root = lstatSync(workspace);
  check(
    root.isDirectory() && root.uid === process.getuid() && !(root.mode & 0o022),
  );
  const used = join(workspace, '.files-used');
  mkdirSync(used, { recursive: true, mode: 0o700 });
  return async function files(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.url !== '/files' ||
      req.method !== 'POST' ||
      req.headers.origin !== site
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      const auth = req.headers.authorization;
      check(
        typeof auth === 'string' &&
          /^Bearer [\w-]{1,2048}\.[\w-]{43}$/.test(auth),
      );
      const [encoded, mac] = auth.slice(7).split('.');
      const expected = createHmac('sha256', key)
        .update(encoded)
        .digest('base64url');
      check(timingSafeEqual(Buffer.from(expected), Buffer.from(mac)));
      const { v, sub, aud, exp, jti, digest } = JSON.parse(
        Buffer.from(encoded, 'base64url').toString(),
      );
      const now = Math.floor(Date.now() / 1000);
      check(
        v === 1 &&
          sub === owner &&
          aud === 'files' &&
          UUID.test(jti) &&
          Number.isSafeInteger(exp) &&
          now < exp &&
          exp <= now + 60,
      );
      const chunks = [];
      let length = 0;
      for await (const chunk of req) {
        length += chunk.length;
        check(length <= LIMIT);
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      check(
        createHash('sha256').update(data).digest('hex') === digest &&
          Date.now() < exp * 1000,
      );
      for (const id of readdirSync(used)) {
        if (
          UUID.test(id) &&
          lstatSync(join(used, id)).mtimeMs < Date.now() - 120000
        )
          rmSync(join(used, id));
      }
      writeFileSync(join(used, jti), '', { flag: 'wx', mode: 0o600 });
      const { action, problem, files } = JSON.parse(utf8.decode(data));
      check(typeof problem === 'string' && UUID.test(problem));
      const path = join(workspace, problem);
      let result = {};
      if (action === 'seed') seed(workspace, path, files);
      else if (action === 'read') result = { files: collect(path) };
      else if (action === 'finish') {
        rmSync(path, { recursive: true, force: true });
        rmSync(path + '.readonly', { force: true });
      } else check(false);
      const body = JSON.stringify(result);
      check(Buffer.byteLength(body) <= LIMIT);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(body);
    } catch {
      res.writeHead(400).end();
    }
  };
}
