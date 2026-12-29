import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { type Database, memberships } from '@project-c/database';
import { and, eq } from 'drizzle-orm';

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

export async function authorize(tx: Tx, userId: string, org: string) {
  const [member] = await tx
    .select({ id: memberships.userId })
    .from(memberships)
    .where(
      and(eq(memberships.userId, userId), eq(memberships.organizationId, org)),
    )
    .for('share');
  if (!member) throw new NotFoundException();
}

// 소속 확인 후, 기존 담당자 값을 잠근 상태에서 검사한다.
export async function requireManager(
  tx: Tx,
  org: string,
  user: string,
  owner: string | null,
) {
  if (owner === user) return;
  if (!owner) {
    const members = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(eq(memberships.organizationId, org))
      .limit(2);
    if (members.length === 1 && members[0].id === user) return;
  }
  throw new ForbiddenException('공고 담당자만 변경할 수 있습니다.');
}
