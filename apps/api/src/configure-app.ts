import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import { json } from 'express';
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
  app.use('/internal/v1/attempts', json({ limit: '16mb' }));
  // 이 파이프가 없으면 @Body({ schema })는 문서만 만들고 검증하지 않는다.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new QueryErrorFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();

  if (options.hasDocs) {
    const config = new DocumentBuilder().setTitle('AI 백준 API').build();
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
