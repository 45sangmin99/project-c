import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  type OnApplicationShutdown,
  Scope,
} from '@nestjs/common';
import {
  createDatabase,
  type Database,
  hasTestAdmin,
  isAdmin,
  TEST_ADMIN_ID,
} from '@project-c/database';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { getUser } from '../identity/user.guard.js';

/** 테스트 전용 풀을 따로 둔다. 없는 테이블을 public에서 찾지 않는다. */
@Injectable()
export class TestAdminDatabase implements OnApplicationShutdown {
  private pool?: Database;

  open(): Database {
    const url = process.env.DATABASE_URL;
    if (
      !url ||
      process.env.WORKSPACE_WEB_ORIGIN !== 'https://sphinxjudge.duckdns.org'
    ) {
      throw new NotFoundException();
    }
    if (!this.pool) {
      const connection = new URL(url);
      // 연결 문자열의 options가 풀 설정을 덮지 못하게 고정한다.
      connection.searchParams.set(
        'options',
        '-c search_path=sphinx_demo_admin',
      );
      this.pool = createDatabase(connection.href, {
        max: 3,
        connectionTimeoutMillis: 2500,
        query_timeout: 6000,
      });
    }
    return this.pool;
  }

  async onApplicationShutdown() {
    await this.pool?.$client.end();
  }
}

/** 한 요청에서 권한을 확인한 DB만 회원·기업·검수 서비스에 건넨다. */
@Injectable({ scope: Scope.REQUEST })
export class OperatorAccess {
  private selected?: Database;
  constructor(
    @Inject(DATABASE) private readonly main: Database,
    private readonly demo: TestAdminDatabase,
  ) {}

  async authorize(userId: string): Promise<void> {
    if (userId === TEST_ADMIN_ID) {
      const sandbox = this.demo.open();
      // 설정 누락이나 잘못된 연결 옵션 때문에 공용 표를 읽을 수 없게 한 번 더 확인한다.
      const result = await sandbox.execute(
        sql`select current_schema() = 'sphinx_demo_admin' as isolated`,
      );
      if (
        result.rows[0]?.isolated !== true ||
        !(await hasTestAdmin(this.main))
      ) {
        throw new NotFoundException();
      }
      this.selected = sandbox;
    } else {
      if (!(await isAdmin(this.main, userId))) throw new NotFoundException();
      this.selected = this.main;
    }
  }

  get database(): Database {
    if (!this.selected) throw new NotFoundException();
    return this.selected;
  }

  get isTest(): boolean {
    return this.database !== this.main;
  }
}

/** 실제 출판·생성 API는 계속 AdminGuard만 통과할 수 있다. */
@Injectable()
export class OperatorGuard implements CanActivate {
  constructor(private readonly access: OperatorAccess) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.access.authorize(getUser(context).id);
    return true;
  }
}
