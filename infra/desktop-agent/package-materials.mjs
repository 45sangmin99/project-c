// 기존 문제의 files.json과 동일한 명시적 허용 목록을 받는다. 디렉터리 탐색이나 업로드는 하지 않는다.
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { maxFile, maxFiles, maxSize, validPath } from './workspace/files.mjs';
import { sensitive } from './workspace/privacy.mjs';

const [, , input, output] = process.argv;
if (!input || !output)
  throw new Error(
    'node package-materials.mjs <files.json> <new-private-directory>',
  );
const directory = resolve(output);
const paths = new Set();
const files = [];
const objects = new Map();
const data = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
if (!Array.isArray(data) || data.length > maxFiles)
  throw new Error('Invalid files.json');
let total = 0;
for (const { path, text } of data) {
  if (
    !validPath(path) ||
    paths.has(path) ||
    typeof text !== 'string' ||
    sensitive(text)
  )
    throw new Error(
      'The input contains an invalid, duplicate or sensitive file',
    );
  const bytes = Buffer.from(text);
  total += bytes.length;
  if (total > maxSize || bytes.length > maxFile)
    throw new Error('Material size exceeds workspace limit');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  objects.set(sha256, bytes);
  paths.add(path);
  files.push({ path, size: bytes.length, sha256 });
}
const parent = await realpath(resolve(directory, '..'));
if (/[\\/](?:public|\.next|dist)(?:[\\/]|$)/i.test(parent))
  throw new Error('Use a private directory');
await mkdir(directory, { mode: 0o700 });
await mkdir(join(directory, 'objects'), { mode: 0o700 });
for (const [hash, bytes] of objects)
  await writeFile(join(directory, 'objects', hash), bytes, {
    mode: 0o600,
    flag: 'wx',
  });
await writeFile(join(directory, 'manifest.json'), JSON.stringify({ files }), {
  mode: 0o600,
  flag: 'wx',
});
process.stdout.write(
  'Prepared ' +
    files.length +
    ' files, ' +
    total +
    ' bytes. No upload performed.\n',
);
