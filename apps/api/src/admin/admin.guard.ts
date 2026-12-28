import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Database, isAdmin } from '@project-c/database';
import { DATABASE } from '../database/database.module.js';
import { getUser } from '../identity/user.guard.js';

/**
 * 서비스 관리자만 통과시킨다. UserGuard 뒤에 붙인다. 다른 회원에게는 없는 주소로 답한다.
 * 관리자에서 빼면 다음 요청부터 막히도록 요청마다 DB에서 확인한다.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!(await isAdmin(this.db, getUser(context).id))) {
      throw new NotFoundException();
    }
    return true;
  }
}
