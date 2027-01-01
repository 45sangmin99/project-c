import {
  Global,
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { createDatabase, type Database } from '@project-c/database';

export const DATABASE = Symbol('DATABASE');

const LOCAL_DATABASE_URL =
  'postgres://postgres:postgres@127.0.0.1:5433/project_c';

/** 연결은 첫 쿼리를 보낼 때 맺는다. */
@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      useFactory: () =>
        createDatabase(
          process.env.DATABASE_URL ?? LOCAL_DATABASE_URL,
          process.env.WORKSPACE_RUNTIME === 'kubernetes'
            ? { connectionTimeoutMillis: 2500, query_timeout: 6000 }
            : {},
        ),
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationShutdown(): Promise<void> {
    await this.db.$client.end();
  }
}
