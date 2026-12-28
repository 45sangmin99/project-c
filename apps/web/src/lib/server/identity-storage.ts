import 'server-only';
import {
  createDatabase,
  openSqliteDatabase,
  type Database,
  type SqliteDatabase,
} from '@project-c/database';
import type { IdentityConfig } from './identity-config';

// 웹 프로세스의 인증 및 내 풀이 저장 어댑터가 하나의 연결 또는 풀을 공유한다.
declare global {
  var sphinxIdentityDb: Database | undefined;
  var sphinxPlaygroundDb: SqliteDatabase | undefined;
}

function getPlaygroundDb(path: string) {
  const db = (globalThis.sphinxPlaygroundDb ??= openSqliteDatabase(path));
  if (db.path !== path) {
    throw new Error('SQLite 파일을 바꾸려면 웹 서버를 다시 시작하세요.');
  }
  return db;
}

/** 소셜 로그인 사용 여부와 독립적으로 배포 시 초기화와 읽기를 검사한다. */
export function checkPlaygroundStorage(): boolean {
  const path = process.env.SPHINX_SQLITE_PATH;
  if (path === undefined) {
    return false;
  }
  getPlaygroundDb(path).check();
  return true;
}

export function getDatabase(config: IdentityConfig): Database | SqliteDatabase {
  const storage = config.storage;
  if (storage.kind === 'sqlite') {
    return getPlaygroundDb(storage.path);
  }
  globalThis.sphinxIdentityDb ??= createDatabase(storage.dbUrl, {
    max: 5,
    connectionTimeoutMillis: 5000,
  });
  return globalThis.sphinxIdentityDb;
}
