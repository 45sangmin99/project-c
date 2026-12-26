import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { PhoneService } from './phone.service.js';
import { ProctoringService } from './proctoring.service.js';
import {
  isFromThisComputer,
  readAccessToken,
  readPhoneToken,
} from './session-access.js';

// 가드는 매개변수를 검증하는 파이프보다 먼저 실행되므로 주소의 ID를 직접 확인한다.
const sessionIdSchema = z.uuid();

/** 감독을 시작한 브라우저만 통과시킨다. 다른 사람에게는 감독이 있는지도 알리지 않는다. */
@Injectable()
export class SessionOwnerGuard implements CanActivate {
  constructor(private readonly proctoring: ProctoringService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (await isSessionOwner(this.proctoring, request)) {
      return true;
    }
    throw new NotFoundException();
  }
}

/** QR 코드로 연결한 휴대폰만 통과시킨다. 다른 휴대폰을 연결하면 이전 휴대폰은 거절된다. */
@Injectable()
export class ConnectedPhoneGuard implements CanActivate {
  constructor(private readonly phone: PhoneService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const sessionId = sessionIdSchema.safeParse(request.params.sessionId);
    if (
      sessionId.success &&
      (await this.phone.isConnectedPhone(
        sessionId.data,
        readPhoneToken(request, sessionId.data),
      ))
    ) {
      return true;
    }
    throw new NotFoundException();
  }
}

/** 담당자만 통과시킨다. */
@Injectable()
export class ReviewerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (isFromThisComputer(context.switchToHttp().getRequest<Request>())) {
      return true;
    }
    throw new NotFoundException();
  }
}

/** 녹화한 영상은 담당자와 본인만 볼 수 있다. */
@Injectable()
export class RecordViewerGuard implements CanActivate {
  constructor(private readonly proctoring: ProctoringService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      isFromThisComputer(request) ||
      (await isSessionOwner(this.proctoring, request))
    ) {
      return true;
    }
    throw new NotFoundException();
  }
}

async function isSessionOwner(
  proctoring: ProctoringService,
  request: Request,
): Promise<boolean> {
  const sessionId = sessionIdSchema.safeParse(request.params.sessionId);
  return (
    sessionId.success &&
    proctoring.isOwner(sessionId.data, readAccessToken(request, sessionId.data))
  );
}
