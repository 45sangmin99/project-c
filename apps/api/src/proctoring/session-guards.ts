import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { watchAttemptsSchema } from '@project-c/contracts';
import type { Request } from 'express';
import { z } from 'zod';
import { Reflector } from '@nestjs/core';
import { AccessTokenVerifier } from '../identity/access-token.js';
import { type Phone, PhoneService } from './phone.service.js';
import { ProctoringService } from './proctoring.service.js';
import {
  type AccessAction,
  AccessLog,
  LogAccess,
} from './reviewer/access-log.js';
import { ReviewerAccess } from './reviewer/reviewer-access.js';
import { readAccessToken, readPhoneToken } from './session-access.js';

// 가드는 매개변수를 검증하는 파이프보다 먼저 실행되므로 주소의 ID를 직접 확인한다.
const sessionIdSchema = z.uuid();
const inviteTokenSchema = z.string().max(200);

/**
 * 감독을 준비한 브라우저만 통과시킨다. 다른 사람에게는 감독이 있는지도 알리지 않는다.
 * 로그인은 보지 않는다. 시험 중에 로그인이 풀려도 녹화를 계속 올려야 하기 때문이다. 기록을 보거나 지우는 주소에는
 * SessionUserGuard를 쓴다.
 */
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

/**
 * 이 감독으로 응시한 회원만 통과시킨다. 같은 컴퓨터를 쓰는 다음 사람은 감독의 쿠키가 남아 있어도 볼 수 없다.
 */
@Injectable()
export class SessionUserGuard implements CanActivate {
  constructor(
    private readonly proctoring: ProctoringService,
    private readonly tokens: AccessTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = await this.tokens.findUser(request);
    if (!user) {
      throw new UnauthorizedException('로그인해야 합니다.');
    }
    if (await isSessionUser(this.proctoring, request, user.id)) {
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

/**
 * 주소의 감독이나 초대, 본문의 초대 목록이 자기 기업의 것인 담당자만 통과시킨다.
 * 로그인하지 않았으면 401, 다른 기업의 것이면 있는지도 알리지 않고 404다. 통과시키기 전에 열람 기록을 남긴다.
 */
@Injectable()
export class ReviewerGuard implements CanActivate {
  constructor(
    private readonly reviewers: ReviewerAccess,
    private readonly tokens: AccessTokenVerifier,
    private readonly log: AccessLog,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = await this.tokens.findUser(request);
    if (!user) {
      throw new UnauthorizedException('로그인해야 합니다.');
    }
    const action = readAction(this.reflector, context);
    const { sessionId } = request.params;
    if (typeof sessionId === 'string') {
      if (!(await canReviewSession(this.reviewers, request, user.id))) {
        throw new NotFoundException();
      }
      await this.log.write(user.id, action, { sessionId }, request);
      return true;
    }
    const inviteTokens = readInviteTokens(request);
    if (!(await this.reviewers.canReviewInvites(user.id, inviteTokens))) {
      throw new NotFoundException();
    }
    await this.log.write(user.id, action, { inviteTokens }, request);
    return true;
  }
}

function readInviteTokens(request: Request): readonly string[] {
  const { inviteToken } = request.params;
  if (inviteToken !== undefined) {
    const token = inviteTokenSchema.safeParse(inviteToken);
    if (!token.success) {
      throw new BadRequestException();
    }
    return [token.data];
  }
  const body = watchAttemptsSchema.safeParse(request.body);
  if (!body.success) {
    throw new BadRequestException();
  }
  return body.data.inviteTokens;
}

/** 이름을 빠뜨리면 기록 없이 열리므로 바로 실패한다. */
function readAction(
  reflector: Reflector,
  context: ExecutionContext,
): AccessAction {
  const action = reflector.get(LogAccess, context.getHandler());
  if (action === undefined) {
    throw new Error('담당자가 부르는 주소에 LogAccess가 없습니다.');
  }
  return action;
}

/** 녹화한 영상은 담당자와 본인만 볼 수 있다. 담당자가 보면 열람 기록을 남긴다. */
@Injectable()
export class RecordViewerGuard implements CanActivate {
  constructor(
    private readonly proctoring: ProctoringService,
    private readonly reviewers: ReviewerAccess,
    private readonly tokens: AccessTokenVerifier,
    private readonly log: AccessLog,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = await this.tokens.findUser(request);
    if (!user) {
      throw new NotFoundException();
    }
    if (await isSessionUser(this.proctoring, request, user.id)) {
      return true;
    }
    const { sessionId } = request.params;
    if (
      typeof sessionId === 'string' &&
      (await canReviewSession(this.reviewers, request, user.id))
    ) {
      const action = readAction(this.reflector, context);
      await this.log.write(user.id, action, { sessionId }, request);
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

async function isSessionUser(
  proctoring: ProctoringService,
  request: Request,
  userId: string,
): Promise<boolean> {
  const sessionId = sessionIdSchema.safeParse(request.params.sessionId);
  return sessionId.success && proctoring.isUserSession(sessionId.data, userId);
}

async function canReviewSession(
  reviewers: ReviewerAccess,
  request: Request,
  userId: string,
): Promise<boolean> {
  const sessionId = sessionIdSchema.safeParse(request.params.sessionId);
  return (
    sessionId.success && reviewers.canReviewSession(userId, sessionId.data)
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
