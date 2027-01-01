import { createHash, randomUUID } from 'node:crypto';
import { constants as fs } from 'node:fs';
import { mkdir, open, readdir, rename, unlink } from 'node:fs/promises';
import { excluded, hasMask, sensitive } from './privacy.mjs';
import { failure } from './local-link.mjs';

export const root = '/workspace';
export const MiB = 1024 * 1024;
export const maxSize = 1024 * MiB;
export const maxFile = 100 * MiB;
export const maxFiles = 10000;
export const previewLimit = 2 * MiB;
const directoryFlags = fs.O_RDONLY | fs.O_NOFOLLOW | fs.O_DIRECTORY;
const regularFlags = fs.O_RDONLY | fs.O_NOFOLLOW | fs.O_NONBLOCK;
const descriptor = (handle) => '/proc/self/fd/' + handle.fd;
export function validPath(path) {
  return (
    typeof path === 'string' &&
    path.length <= 1024 &&
    !sensitive(path) && !hasMask(path) &&
    !/[\\\p{Cc}]/u.test(path) &&
    path
      .split('/')
      .every(
        (p) =>
          p &&
          p !== '.' &&
          p !== '..' &&
          Buffer.byteLength(p) <= 255 &&
          !excluded(p),
      )
  );
}
export async function initRoot() {
  await mkdir(root, { recursive: true });
  const dir = await open(root, directoryFlags);
  try {
    await dir.chown(0, 12000);
    await dir.chmod(0o2770);
  } finally {
    await dir.close();
  }
}

// 경로 요소를 매 단계 고정한다. 읽기와 교체 사이에 생긴 외부 심볼릭 링크를 따르지 않는다.
/** base를 넣으면 제출하는 폴더가 아닌 다른 워크트리를 다룬다. */
export async function at(path, create, callback, base = root) {
  if (!validPath(path)) throw failure('PATH');
  const parts = path.split('/');
  const name = parts.pop();
  let dir = await open(base, directoryFlags);
  try {
    for (const part of parts) {
      const next = descriptor(dir) + '/' + part;
      let made = false;
      if (create) {
        try {
          await mkdir(next, { mode: 0o770 });
          made = true;
        } catch (e) {
          if (e.code !== 'EEXIST') throw e;
        }
      }
      const child = await open(next, directoryFlags);
      await dir.close();
      dir = child;
      if (made) {
        await dir.chown(0, 12000);
        await dir.chmod(0o2770);
      }
    }
    return await callback(descriptor(dir) + '/' + name, descriptor(dir));
  } finally {
    await dir.close();
  }
}
export function signature(info) {
  return [info.dev, info.ino, info.size, info.ctimeMs, info.mtimeMs].join('/');
}
export async function readStable(path, callback, base) {
  return at(path, false, async (name) => {
    const file = await open(name, regularFlags);
    try {
      const info = await file.stat();
      if (!info.isFile() || info.nlink !== 1) throw failure('PATH');
      if (info.size > maxFile) throw failure('OVERSIZE');
      const data = await callback(file, info);
      const last = await file.stat();
      if (signature(info) !== signature(last) || last.nlink !== 1)
        throw failure('CHANGED');
      return data;
    } finally {
      await file.close();
    }
  }, base);
}

export async function inventory(base = root) {
  const items = [];
  let bytes = 0;
  const visit = async (dir, parent) => {
    const children = await readdir(descriptor(dir), { withFileTypes: true });
    for (const entry of children) {
      const path = parent + entry.name;
      if (!validPath(path) || entry.isSymbolicLink()) continue;
      const name = descriptor(dir) + '/' + entry.name;
      try {
        if (entry.isDirectory()) {
          const child = await open(name, directoryFlags);
          try {
            await visit(child, path + '/');
          } finally {
            await child.close();
          }
        } else if (entry.isFile()) {
          const file = await open(name, regularFlags);
          try {
            const info = await file.stat();
            if (info.isFile() && info.nlink === 1) {
              bytes += info.size;
              items.push({ path, size: info.size, stamp: signature(info) });
            }
          } finally {
            await file.close();
          }
        }
      } catch (e) {
        if (!['ENOENT', 'ENOTDIR', 'ELOOP'].includes(e.code)) throw e;
      }
    }
  };
  const dir = await open(base, directoryFlags);
  try {
    await visit(dir, '');
  } finally {
    await dir.close();
  }
  items.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { items, bytes };
}
export function warnings(items, bytes, limit) {
  const warn = [];
  if (bytes >= maxSize * 0.8)
    warn.push('작업 공간의 80% 이상을 사용하고 있습니다.');
  if (items.length >= maxFiles * 0.8)
    warn.push('보관할 수 있는 파일 수의 80% 이상입니다.');
  if (items.some((f) => f.size >= maxFile * 0.8))
    warn.push('80MB 이상인 파일이 있습니다. 파일당 한도는 100MB입니다.');
  if (bytes >= limit * 0.8)
    warn.push(
      bytes > limit
        ? '제출 용량을 초과했습니다. 파일을 삭제해 주세요.'
        : '제출 용량의 80% 이상입니다.',
    );
  return warn;
}
/** 저장소를 되살리려고 함께 저장하는 묶음이다. 응시자의 파일이 아니므로 목록에 보이지 않는다. */
export const isInternal = (path) => path.startsWith('.sphinx/');
export async function list(limit, base) {
  const { items, bytes } = await inventory(base);
  return {
    files: items.filter(({ path }) => !isInternal(path)).map(({ path, size }) => ({ path, size })),
    bytes,
    warnings: warnings(items, bytes, limit),
  };
}
export async function details(limit) {
  const { items, bytes } = await inventory();
  const doc = items.find((item) =>
    /^readme(?:\.(?:md|txt|rst))?$/i.test(item.path),
  );
  const readme = doc ? await readText(doc.path).catch(() => '') : '';
  const missing = [
    ['빌드', /빌드|build|컴파일|compile/i],
    ['실행', /실행|\brun\b|start|serve/i],
    ['패키지', /패키지|설치|의존|dependenc|requirements|install|npm ci/i],
  ]
    .filter(([, rx]) => !rx.test(readme))
    .map(([label]) => label);
  return {
    bytes:
      items.length > maxFiles || items.some((f) => f.size > maxFile)
        ? Math.max(limit + 1, bytes)
        : bytes,
    warnings: missing.length
      ? [
          'README에서 ' +
            missing.join('·') +
            ' 안내를 찾지 못했습니다. 그래도 제출할까요?',
        ]
      : [],
  };
}
export async function readText(path, base) {
  return readStable(path, async (file, info) => {
    if (info.size > previewLimit) throw failure('PREVIEW_LIMIT');
    const content = await file.readFile();
    if (content.includes(0)) throw failure('BINARY');
    return new TextDecoder('utf-8', { fatal: true }).decode(content);
  }, base);
}
export async function replace(path, write, base) {
  await at(path, true, async (destination, dir) => {
    const temp = dir + '/.sphinx-' + randomUUID();
    const handle = await open(
      temp,
      fs.O_WRONLY | fs.O_CREAT | fs.O_EXCL | fs.O_NOFOLLOW,
      0o660,
    );
    try {
      await write(handle);
      await handle.chown(0, 12000);
      await handle.chmod(0o660);
      await handle.sync();
      await handle.close();
      await rename(temp, destination);
    } finally {
      await handle.close();
      await unlink(temp).catch(() => undefined);
    }
  }, base);
}
// 실제 저장 직전의 파일을 측정한다. 관찰 중 교체된 파일의 주체는 추정하지 않는다.
export async function beforeHash(path, base) {
  try {
    return await readStable(path, async file => {
      const hash=createHash('sha256');
      for await (const chunk of file.createReadStream({autoClose:false})) hash.update(chunk);
      return hash.digest('hex');
    }, base);
  } catch (err) {
    if(err.code==='ENOENT') return null;
    throw err;
  }
}
export async function edit(path, text, base) {
  if (sensitive(text)) throw failure('SENSITIVE');
  const data = Buffer.from(text);
  if (data.length > previewLimit) throw failure('PREVIEW_LIMIT');
  const { items, bytes } = await inventory(base);
  const previous = items.find((item) => item.path === path);
  if (
    (!previous && items.length >= maxFiles) ||
    bytes - (previous?.size ?? 0) + data.length > maxSize
  )
    throw failure('OVERSIZE');
  await replace(path, (handle) => handle.writeFile(data), base);
  return createHash('sha256').update(data).digest('hex');
}
export async function remove(path, base) {
  return at(path, false, (name) => unlink(name), base);
}
