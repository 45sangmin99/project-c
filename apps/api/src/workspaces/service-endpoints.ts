import { createServer } from 'node:https';
import { readFileSync } from 'node:fs';
import { TLSSocket } from 'node:tls';
import type { INestApplication } from '@nestjs/common';
import type { Express, Request, Response, NextFunction } from 'express';
import type { Database } from '@project-c/database';
import { sql } from 'drizzle-orm';
import { DATABASE } from '../database/database.module.js';
import { WorkspaceConfig } from './workspace-config.js';

export function configureService(app: INestApplication) {
  const config = app.get(WorkspaceConfig);
  config.ensureEnabled();
  const db = app.get<Database>(DATABASE);
  const handler: Express = app.getHttpAdapter().getInstance();
  let draining = false;
  handler.get('/livez', (_req, res) => res.sendStatus(200));
  handler.get('/readyz', async (_req, res) => {
    if (draining) {
      res.sendStatus(503);
      return;
    }
    try {
      await db.execute(sql`select 1 from workspace_tasks where ready limit 1`);
      res.sendStatus(200);
    } catch {
      res.sendStatus(503);
    }
  });
  if (config.role !== 'api') {
    process.once('SIGTERM', () => {
      draining = true;
    });
    return;
  }
  // 전용 인증서를 쓰는 내부 포트 외에는 수집 API가 열리지 않는다.
  handler.use((req: Request, res: Response, next: NextFunction) => {
    const internal =
      req.socket instanceof TLSSocket && req.socket.localPort === 4443;
    if (internal !== /^\/internal\/v1\/attempts\//i.test(req.path)) {
      res.sendStatus(404);
      return;
    }
    next();
  });
  const listener = createServer(
    {
      minVersion: 'TLSv1.2',
      key: readFileSync('/etc/sphinx/collector/tls.key'),
      cert: readFileSync('/etc/sphinx/collector/tls.crt'),
    },
    handler,
  );
  listener.listen(4443, '0.0.0.0');
  process.once('SIGTERM', () => {
    draining = true;
    listener.close();
  });
  process.once('SIGINT', () => listener.close());
}
