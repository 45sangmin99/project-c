import { randomBytes, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * 파일에 적어 둔 비밀번호를 읽는다. 처음이면 무작위로 만들어 이 컴퓨터의 사용자만 읽을 수 있게 적는다.
 * 여러 프로세스가 함께 켜져도 먼저 만든 것 하나를 같이 쓴다.
 */
export async function readOrCreatePassword(path: string): Promise<string> {
  const saved = await readPassword(path);
  if (saved !== null) {
    return saved;
  }
  await mkdir(dirname(path), { recursive: true });
  // 다 적은 파일에 이름을 붙인다. 바로 만들면 다른 프로세스가 비어 있는 파일을 읽을 수 있다.
  const draft = `${path}.${randomUUID()}`;
  try {
    await writeFile(draft, `${randomBytes(18).toString('base64url')}\n`, {
      flag: 'wx',
      mode: 0o600,
    });
    await link(draft, path);
  } catch (error) {
    if (!hasCode(error, 'EEXIST')) {
      throw error;
    }
  } finally {
    await rm(draft, { force: true });
  }
  const created = await readPassword(path);
  if (created === null) {
    throw new Error(`담당자 비밀번호를 만들지 못했습니다: ${path}`);
  }
  return created;
}

async function readPassword(path: string): Promise<string | null> {
  let password: string;
  try {
    password = (await readFile(path, 'utf8')).trim();
  } catch (error) {
    if (hasCode(error, 'ENOENT')) {
      return null;
    }
    throw error;
  }
  if (password === '') {
    throw new Error(
      `담당자 비밀번호 파일이 비어 있습니다. 지우고 다시 켜세요: ${path}`,
    );
  }
  return password;
}

function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
