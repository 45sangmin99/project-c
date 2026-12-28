import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { AccessTokenVerifier, type CurrentUser } from './access-token.js';

const usersByRequest = new WeakMap<Request, CurrentUser>();

/** 로그인한 회원만 통과시킨다. 핸들러에서는 @User()로 회원을 받는다. */
@Injectable()
export class UserGuard implements CanActivate {
  constructor(private readonly tokens: AccessTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = await this.tokens.findUser(request);
    if (!user) {
      throw new UnauthorizedException('로그인해야 합니다.');
    }
    usersByRequest.set(request, user);
    return true;
  }
}

/** UserGuard가 먼저 통과시킨 요청의 회원 */
export function getUser(context: ExecutionContext): CurrentUser {
  const user = usersByRequest.get(context.switchToHttp().getRequest<Request>());
  if (!user) {
    throw new Error('UserGuard 없이 회원을 찾았습니다.');
  }
  return user;
}

/** UserGuard를 붙인 핸들러에서만 쓴다. */
export const User = createParamDecorator(
  (_: unknown, context: ExecutionContext): CurrentUser => getUser(context),
);
