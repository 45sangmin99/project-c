import {
  chmodSync,
  linkSync,
  mkdtempSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  completeAttempt,
  findIdentityUser,
  issueIdentitySession,
  listPracticeStates,
  listSubmissionTimes,
  loadAttempt,
  openSqliteDatabase,
  revokeIdentitySession,
  saveAttempt,
} from './index.js';

let directory: string;
let file: string;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'sphinx-sqlite-'));
  file = join(directory, 'sphinx.sqlite');
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

/** 정지되지 않은 회원의 세션 */
async function signIn(
  ...args: Parameters<typeof issueIdentitySession>
): Promise<string> {
  const token = await issueIdentitySession(...args);
  if (token === null) {
    throw new Error('정지된 회원입니다.');
  }
  return token;
}

test('SQLite에 로그인한 사용자와 풀이를 보존하고 재시작 후 같은 제출만 완료한다', async () => {
  const profile = { provider: 'google' as const, subject: '123', name: '연습' };
  const expiresAt = new Date(Date.now() + 60000);
  let db = openSqliteDatabase(file);
  try {
    db.check();
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const token = await signIn(db, { profile, expiresAt });
    const user = await findIdentityUser(db, token);
    if (!user) {
      throw new Error('계정 확인 실패');
    }
    const other = await signIn(db, {
      profile: { ...profile, provider: 'github' },
      expiresAt,
    });
    const second = await findIdentityUser(db, other);
    if (!second) {
      throw new Error('계정 확인 실패');
    }
    expect(second.id).not.toBe(user.id);
    const submission = { userId: user.id, key: 'project-c:submission:1001' };
    const value = {
      submittedAt: 42,
      studio: { files: ['내용'] },
      answers: null,
    };
    const draft = {
      userId: user.id,
      key: 'project-c:solver:practice:1001',
      value: { remaining: 2 },
    };
    await saveAttempt(db, { ...submission, value, state: 'submitted' });
    await saveAttempt(db, { ...draft, state: 'paused' });
    db.close();
    db = openSqliteDatabase(file);
    expect(await findIdentityUser(db, token)).toEqual(user);
    expect(await listPracticeStates(db, user.id)).toEqual({ '1001': 'paused' });
    expect(await listSubmissionTimes(db, user.id)).toEqual({ '1001': 42 });
    expect(await listSubmissionTimes(db, second.id)).toEqual({});
    expect(
      await loadAttempt(db, { ...submission, userId: second.id }),
    ).toBeNull();
    const update = {
      ...submission,
      answers: ['설명'],
      expectedSubmittedAt: 42,
    };
    expect(await completeAttempt(db, { ...update, userId: second.id })).toBe(
      false,
    );
    expect(
      await completeAttempt(db, { ...update, expectedSubmittedAt: 99 }),
    ).toBe(false);
    expect(await completeAttempt(db, update)).toBe(true);
    expect(await completeAttempt(db, { ...update, answers: ['변경'] })).toBe(
      false,
    );
    await saveAttempt(db, { ...draft, state: null });
    expect(await listPracticeStates(db, user.id)).toEqual({
      '1001': 'completed',
    });
    expect(await loadAttempt(db, submission)).toEqual({
      ...value,
      answers: update.answers,
    });
    const replacement = await signIn(db, {
      profile: { ...profile, name: '변경' },
      previousToken: token,
      expiresAt,
    });
    expect(await findIdentityUser(db, token)).toBeNull();
    expect(await findIdentityUser(db, replacement)).toEqual({
      id: user.id,
      name: '변경',
    });
    await revokeIdentitySession(db, replacement);
    expect(await findIdentityUser(db, replacement)).toBeNull();
    const expired = await signIn(db, {
      profile,
      expiresAt: new Date(0),
    });
    expect(await findIdentityUser(db, expired)).toBeNull();
  } finally {
    db.close();
  }
});

test('상대 경로, 열린 권한, 심볼릭 링크와 하드링크를 거부한다', () => {
  expect(() => openSqliteDatabase(':memory:')).toThrow();
  expect(() => openSqliteDatabase(directory + '/../escape')).toThrow();
  chmodSync(directory, 0o755);
  expect(() => openSqliteDatabase(file)).toThrow();
  chmodSync(directory, 0o700);
  const target = join(directory, 'target');
  writeFileSync(target, '', { mode: 0o600 });
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const path = file + suffix;
    symlinkSync(target, path);
    expect(() => openSqliteDatabase(file)).toThrow();
    rmSync(path);
    linkSync(target, path);
    expect(() => openSqliteDatabase(file)).toThrow();
    rmSync(path);
    writeFileSync(path, '', { mode: 0o644 });
    chmodSync(path, 0o644);
    expect(() => openSqliteDatabase(file)).toThrow();
    rmSync(path);
  }
});
