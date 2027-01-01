import { NotFoundException } from '@nestjs/common';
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
