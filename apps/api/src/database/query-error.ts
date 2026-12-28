import { type ArgumentsHost, Catch } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { DrizzleQueryError } from 'drizzle-orm';

/** Drizzle의 오류 문구에는 쿼리에 넣은 값이 모두 들어 있다. 초대 토큰 같은 값이 서버 기록에 남지 않게 원인만 남긴다. */
export function hideQueryValues(error: unknown): unknown {
  return error instanceof DrizzleQueryError
    ? (error.cause ?? new Error('쿼리가 실패했습니다.'))
    : error;
}

/** 처리하지 못한 오류를 기록하기 전에 쿼리의 값을 지운다. 응답은 그대로 500이다. */
@Catch()
export class QueryErrorFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost): void {
    super.catch(hideQueryValues(exception), host);
  }
}
