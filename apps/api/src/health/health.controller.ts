import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation } from '@nestjs/swagger';
import { type Health, healthSchema } from '@project-c/contracts';

@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: '서버 상태 확인' })
  @ApiOkResponse({ standardSchema: healthSchema })
  check(): Health {
    return { service: 'api', status: 'ok' };
  }
}
