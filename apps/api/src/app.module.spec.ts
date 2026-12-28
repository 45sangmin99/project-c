import { Test } from '@nestjs/testing';
import { expect, test } from 'vitest';
import { AppModule } from './app.module.js';
import { HealthController } from './health/health.controller.js';

test('모듈이 조립되고 상태를 알려 준다', async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  expect(module.get(HealthController).check()).toEqual({
    service: 'api',
    status: 'ok',
  });
});
