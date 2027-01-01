import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { json, raw } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { QueryErrorFilter } from './database/query-error.js';

export interface AppOptions {
  /** API 문서를 /api/docs에 연다. 운영 환경에서는 켜지 않는다. */
  hasDocs: boolean;
}

export function configureApp(app: INestApplication, options: AppOptions): void {
  app.setGlobalPrefix('api', { exclude: ['internal/v1/attempts/:id/*rest'] });
  app.use(
    ['/api/v1/attempts', '/internal/v1/attempts'],
    (_req: Request, res: Response, next: NextFunction) => {
      res.setHeader('Cache-Control', 'private, no-store');
      next();
    },
  );
  const applicantJson = json({ limit: '1mb', inflate: false });
  const applicantCsv = raw({ type: 'text/csv', limit: '1mb', inflate: false });
  app.use(
    /^\/api\/company\/recruiting\/[^/]+\/jobs\/[^/]+\/applicants(?:\/(?:imports|removals))?\/?$/i,
    (req: Request, res: Response, next: NextFunction) => {
      res.setHeader('Cache-Control', 'private, no-store');
      const parser = req.is('text/csv') ? applicantCsv : applicantJson;
      parser(req, res, (err?: { status?: number }) => {
        if (err?.status === 413) {
          res.sendStatus(413);
          return;
        }
        next(err);
      });
    },
  );
  // 여러 파일이 포함된 평가와 작업 기록만 본문 크기 제한을 늘린다.
  const assessmentJson = json({ limit: '2mb' });
  app.use(
    [
      '/api/company/assessments',
      /^\/api\/v1\/attempts\/[^/]+\/answers\/?$/,
      /^\/api\/company\/recruiting\/[^/]+\/?$/,
      /^\/api\/invites\/[^/]+\/assessment\//,
    ],
    (req: Request, res: Response, next: NextFunction) =>
      assessmentJson(req, res, next),
  );
  // Nest는 jsonParser라는 이름이 이미 있으면 기본 파서를 앱 전체에서 생략한다.
  // 수집 경로만 별도 함수로 감싸고 나머지 API에는 기존 본문 제한을 유지한다.
  if (process.env.WORKSPACES_ENABLED === 'true') {
    const parseCollector = json({ limit: '16mb' });
    app.use(
      '/internal/v1/attempts',
      (req: Request, res: Response, next: NextFunction) =>
        parseCollector(req, res, next),
    );
  }
  // 이 파이프가 없으면 @Body({ schema })는 문서만 만들고 검증하지 않는다.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new QueryErrorFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();

  if (options.hasDocs) {
    const config = new DocumentBuilder()
      .setTitle('AI 백준 API')
      .addCookieAuth(
        '__Host-sphinx-access',
        { type: 'apiKey', in: 'cookie' },
        'session',
      )
      .build();
    const content = SwaggerModule.createDocument(app, config);
    app.use(
      '/api/docs',
      apiReference({
        content,
        // 문서를 Scalar 서버로 보낼 수 있는 기능과 광고를 끈다.
        agent: { disabled: true },
        showDeveloperTools: 'never',
        hideClientButton: true,
      }),
    );
  }
}
