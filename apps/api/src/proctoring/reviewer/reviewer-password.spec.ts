import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readOrCreatePassword } from './reviewer-password.js';

let folder: string;
let path: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'reviewer-password-'));
  path = join(folder, '.local', 'reviewer-password');
});

afterEach(async () => {
  await rm(folder, { recursive: true });
});

test('처음에 무작위로 만들고, 다시 켜도 같은 비밀번호를 쓴다', async () => {
  const password = await readOrCreatePassword(path);

  expect(password).toMatch(/^[\w-]{24}$/);
  expect(await readOrCreatePassword(path)).toBe(password);
  const other = join(folder, 'other');
  expect(await readOrCreatePassword(other)).not.toBe(password);
});

test.skipIf(process.platform === 'win32')(
  '이 컴퓨터의 다른 사용자는 파일을 읽을 수 없다',
  async () => {
    await readOrCreatePassword(path);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  },
);

test('여러 프로세스가 함께 켜져도 비밀번호는 하나고, 임시 파일이 남지 않는다', async () => {
  const passwords = await Promise.all(
    Array.from({ length: 8 }, () => readOrCreatePassword(path)),
  );

  expect(new Set(passwords).size).toBe(1);
  expect(await readdir(join(folder, '.local'))).toEqual(['reviewer-password']);
});

test('비어 있는 파일을 비밀번호로 쓰지 않는다', async () => {
  const empty = join(folder, 'empty');
  await writeFile(empty, '\n');
  await expect(readOrCreatePassword(empty)).rejects.toThrow('비어 있습니다');
});
