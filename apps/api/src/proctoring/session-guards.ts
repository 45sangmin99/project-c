import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { type Phone, PhoneService } from './phone.service.js';
import { ProctoringService } from './proctoring.service.js';
import { ReviewerAuth } from './reviewer/reviewer-auth.js';
import { readAccessToken, readPhoneToken } from './session-access.js';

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

/** 연결한 적이 있는 휴대폰을 통과시킨다. 바꾼 휴대폰이 어떤 영상을 올릴 수 있는지는 서비스가 확인한다. */
@Injectable()
export class PhoneUploaderGuard implements CanActivate {
  constructor(private readonly phone: PhoneService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    await findKnownPhone(this.phone, request);
    return true;
  }
}

/** 지금 쓰는 휴대폰만 통과시킨다. 다른 휴대폰으로 바꿨으면 403으로 알려, 지워진 감독(404)과 구별하게 한다. */
@Injectable()
export class ConnectedPhoneGuard implements CanActivate {
  constructor(private readonly phone: PhoneService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const { replacedAt } = await findKnownPhone(this.phone, request);
    if (replacedAt !== null) {
      throw new ForbiddenException('다른 휴대폰으로 바꿨습니다.');
    }
    return true;
  }
}

/** 로그인한 담당자만 통과시킨다. 401로 알려 비밀번호를 묻게 한다. */
@Injectable()
export class ReviewerGuard implements CanActivate {
  constructor(private readonly reviewer: ReviewerAuth) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (await this.reviewer.isReviewer(request)) {
      return true;
    }
    throw new UnauthorizedException('담당자로 로그인해야 합니다.');
  }
}

/** 녹화한 영상은 담당자와 본인만 볼 수 있다. */
@Injectable()
export class RecordViewerGuard implements CanActivate {
  constructor(
    private readonly proctoring: ProctoringService,
    private readonly reviewer: ReviewerAuth,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      (await this.reviewer.isReviewer(request)) ||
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

async function findKnownPhone(
  phones: PhoneService,
  request: Request,
): Promise<Phone> {
  const sessionId = sessionIdSchema.safeParse(request.params.sessionId);
  const phone = sessionId.success
    ? await phones.findPhone(
        sessionId.data,
        readPhoneToken(request, sessionId.data),
      )
    : undefined;
  if (!phone) {
    throw new NotFoundException();
  }
  return phone;
}
