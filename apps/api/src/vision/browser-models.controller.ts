import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { ModelUnavailableError } from './errors.js';
import { BrowserModelsService } from './browser-models.service.js';

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

@ApiTags('시험 감독 모델')
@Controller('proctoring/models')
export class BrowserModelsController {
  constructor(private readonly models: BrowserModelsService) {}

  @Get(':sha256')
  @ApiOperation({ summary: '응시자의 브라우저에서 돌릴 모델 파일' })
  async download(
    @Param('sha256', { schema: sha256Schema }) sha256: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const path = await this.findPath(sha256);
    if (path === undefined) {
      throw new NotFoundException();
    }
    const { size } = await stat(path);
    // 주소가 파일의 해시이므로 내용이 바뀌지 않는다. 실패한 응답까지 저장하지 않도록 여기에서 붙인다.
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return new StreamableFile(createReadStream(path), { length: size });
  }

  private async findPath(sha256: string): Promise<string | undefined> {
    try {
      return await this.models.findPath(sha256);
    } catch (error) {
      if (error instanceof ModelUnavailableError) {
        throw new ServiceUnavailableException('모델을 준비하지 못했습니다.');
      }
      throw error;
    }
  }
}
