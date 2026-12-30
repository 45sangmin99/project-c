import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  realpathSync,
  type Stats,
} from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { IdentityProfile, IdentityUser } from './identity.js';
import type { AttemptSnapshot, PracticeState } from './attempts.js';

// PlayGround 전용. PostgreSQL 마이그레이션과 별도로 관리하고 standalone에 포함한다.
const SCHEMA_V1 = `
  CREATE TABLE identity_users (
    id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK(provider IN ('google','github')),
    subject TEXT NOT NULL,
    name TEXT NOT NULL,
    UNIQUE(provider, subject)
  ) STRICT;
  CREATE TABLE identity_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX identity_sessions_user_idx ON identity_sessions(user_id);
  CREATE INDEX identity_sessions_expiry_idx ON identity_sessions(expires_at);
  CREATE TABLE attempt_snapshots (
    user_id TEXT NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    state TEXT CHECK(state IN ('paused','in-progress','submitted','completed')),
    value TEXT NOT NULL CHECK(json_valid(value) AND json_type(value)='object'),
    updated_at INTEGER NOT NULL,
    PRIMARY KEY(user_id,key)
  ) STRICT;
  PRAGMA user_version=1;
`;

function transaction(db: DatabaseSync, write: () => void) {
  db.exec('BEGIN IMMEDIATE');
  try {
    write();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function initialize(db: DatabaseSync) {
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;');
  transaction(db, () => {
    const version = db.prepare('PRAGMA user_version').get()?.user_version;
    if (
      version === 0 &&
      !db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()
    ) {
      db.exec(SCHEMA_V1);
    } else if (version !== 1) {
      throw new Error('지원하지 않는 SQLite 스키마입니다.');
    }
  });
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
}

function ownedByWeb(stat: Stats) {
  return (
    stat.uid === process.getuid?.() &&
    (process.platform !== 'linux' || stat.gid === process.getgid?.())
  );
}

function requirePrivateFile(file: Stats) {
  if (
    !file.isFile() ||
    file.nlink !== 1 ||
    (file.mode & 0o7777) !== 0o600 ||
    !ownedByWeb(file)
  ) {
    throw new Error(
      'SQLite 파일의 소유자, 권한 또는 형식이 올바르지 않습니다.',
    );
  }
}

function validateStorage(path: string) {
  if (!isAbsolute(path) || path.includes('\0') || path !== resolve(path)) {
    throw new Error('SQLite 절대 경로가 필요합니다.');
  }
  const directory = dirname(path);
  const parent = lstatSync(directory);
  if (
    !parent.isDirectory() ||
    !ownedByWeb(parent) ||
    (parent.mode & 0o7777) !== 0o700 ||
    (process.platform === 'linux' && realpathSync(directory) !== directory)
  ) {
    throw new Error('SQLite 전용 디렉터리를 확인하세요.');
  }
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const file = lstatSync(path + suffix, { throwIfNoEntry: false });
    if (file) {
      requirePrivateFile(file);
    }
  }
}

export function openSqliteDatabase(path: string) {
  // 배포 시 준비한 전용 볼륨만 사용한다. 잘못된 경로에서는 임시 DB를 만들지 않는다.
  validateStorage(path);
  const fd = openSync(
    path,
    constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW,
    0o600,
  );
  try {
    requirePrivateFile(fstatSync(fd));
  } finally {
    closeSync(fd);
  }
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const db = new DatabaseSync(path, { timeout: 1500, allowExtension: false });
  function check(): void {
    validateStorage(path);
    db.prepare(
      `SELECT u.id, u.provider, u.subject, u.name, s.token_hash, s.expires_at,
        a.key, a.state, a.value, a.updated_at
      FROM identity_users u JOIN identity_sessions s ON s.user_id=u.id
      JOIN attempt_snapshots a ON a.user_id=u.id LIMIT 0`,
    ).get();
  }
  try {
    initialize(db);
    check();
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    sqlite: true as const,
    path,
    check,
    close(): void {
      db.close();
    },
    issue({
      profile,
      tokenHash,
      previousHash,
      expiresAt,
    }: {
      profile: IdentityProfile;
      tokenHash: string;
      previousHash: string | null;
      expiresAt: Date;
    }): void {
      transaction(db, () => {
        const user = db
          .prepare(
            `INSERT INTO identity_users(id,provider,subject,name) VALUES(?,?,?,?)
          ON CONFLICT(provider,subject) DO UPDATE SET name=excluded.name RETURNING id`,
          )
          .get(randomUUID(), profile.provider, profile.subject, profile.name);
        if (typeof user?.id !== 'string') {
          throw new Error('사용자 계정을 저장하지 못했습니다.');
        }
        db.prepare(
          'DELETE FROM identity_sessions WHERE expires_at<=? OR token_hash=?',
        ).run(Date.now(), previousHash);
        db.prepare(
          'INSERT INTO identity_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)',
        ).run(tokenHash, user.id, expiresAt.getTime());
      });
    },
    findUser(hash: string): IdentityUser | null {
      const row = db
        .prepare(
          `SELECT u.id,u.name FROM identity_sessions s
        JOIN identity_users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>? LIMIT 1`,
        )
        .get(hash, Date.now());
      if (!row) {
        return null;
      }
      if (typeof row.id !== 'string' || typeof row.name !== 'string') {
        throw new Error('잘못된 사용자 기록입니다.');
      }
      return { id: row.id, name: row.name };
    },
    revoke(hash: string): void {
      db.prepare('DELETE FROM identity_sessions WHERE token_hash=?').run(hash);
    },
    save({ userId, key, value, state }: AttemptSnapshot): void {
      db.prepare(
        `INSERT INTO attempt_snapshots(user_id,key,state,value,updated_at) VALUES(?,?,?,?,?)
        ON CONFLICT(user_id,key) DO UPDATE SET state=excluded.state,value=excluded.value,updated_at=excluded.updated_at`,
      ).run(userId, key, state, JSON.stringify(value), Date.now());
    },
    load({
      userId,
      key,
    }: Pick<AttemptSnapshot, 'userId' | 'key'>): Record<
      string,
      unknown
    > | null {
      const row = db
        .prepare(
          'SELECT value FROM attempt_snapshots WHERE user_id=? AND key=?',
        )
        .get(userId, key);
      if (!row) {
        return null;
      }
      if (typeof row.value !== 'string') {
        throw new Error('잘못된 풀이 기록입니다.');
      }
      const value: unknown = JSON.parse(row.value);
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('잘못된 풀이 형식입니다.');
      }
      return Object.fromEntries(Object.entries(value));
    },
    submissionTimes(userId: string) {
      return db
        .prepare(
          `SELECT key,json_extract(value,'$.submittedAt') AS stamp FROM attempt_snapshots WHERE user_id=? AND state IN ('completed','submitted')`,
        )
        .all(userId);
    },
    states(userId: string): { key: string; state: PracticeState }[] {
      return db
        .prepare(
          `SELECT key,state FROM attempt_snapshots WHERE user_id=? AND state IS NOT NULL ORDER BY key`,
        )
        .all(userId)
        .map(({ key, state }) => {
          if (
            typeof key !== 'string' ||
            (state !== 'paused' &&
              state !== 'in-progress' &&
              state !== 'submitted' &&
              state !== 'completed')
          ) {
            throw new Error('잘못된 풀이 상태입니다.');
          }
          return { key, state };
        });
    },
    complete({
      userId,
      key,
      expectedSubmittedAt,
      answers,
    }: {
      userId: string;
      key: string;
      expectedSubmittedAt: number;
      answers: readonly string[];
    }): boolean {
      const result = db
        .prepare(
          `UPDATE attempt_snapshots
        SET state='completed',value=json_set(value,'$.answers',json(?)),updated_at=?
        WHERE user_id=? AND key=? AND state='submitted' AND json_extract(value,'$.submittedAt')=?`,
        )
        .run(
          JSON.stringify(answers),
          Date.now(),
          userId,
          key,
          expectedSubmittedAt,
        );
      return result.changes === 1;
    },
  };
}
export type SqliteDatabase = ReturnType<typeof openSqliteDatabase>;
