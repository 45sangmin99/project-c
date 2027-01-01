import {
  Controller,
  Get,
  Inject,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
} from '@nestjs/swagger';
import { type Health, healthSchema } from '@project-c/contracts';
import {
  checkAssessmentAccess,
  type Database,
  proctoringSessions,
} from '@project-c/database';
import { DATABASE } from '../database/database.module.js';
import { hideQueryValues } from '../database/query-error.js';

@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({ summary: '서버 상태 확인' })
  @ApiOkResponse({ standardSchema: healthSchema })
  check(): Health {
    return { service: 'api', status: 'ok' };
  }

  /** 배포할 때 새 서버로 바꾸기 전에 부른다. 마이그레이션을 적용하지 않은 DB도 걸러 낸다. */
  @Get('ready')
  @ApiOperation({ summary: 'DB까지 연결되는지 확인' })
  @ApiOkResponse({ standardSchema: healthSchema })
  @ApiServiceUnavailableResponse()
  async checkReady(): Promise<Health> {
    try {
      await this.db
        .select({ id: proctoringSessions.id })
        .from(proctoringSessions)
        .limit(1);
      await checkAssessmentAccess(this.db);
    } catch (error) {
      // 이유에는 DB 주소가 들어 있을 수 있어 응답하지 않고 기록에만 남긴다.
      this.logger.error(`DB에 연결하지 못했습니다. ${hideQueryValues(error)}`);
      throw new ServiceUnavailableException();
    }
    return this.check();
  }
}
