import { DomainError } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';

/** The one answer for a person who does not exist and for one of another company. */
export function personMissing(userId: string): DomainError {
  return new DomainError('not_found', `user ${userId} is not visible`, { reason: 'user_missing' });
}

/**
 * Refuses a read about a person who holds no role in a company of the request, as one who does not
 * exist: the one rule for their page, their sign-ins and their phones, so that an administrator of
 * one company learns nothing of a person who works only in another. Row security shows the rows of
 * `sessions` and `mobile_devices` to a user administrator whatever the company, so it does not
 * answer this.
 */
export async function assertPersonInRequest(
  ctx: Pick<RequestContext, 'tx' | 'entityIds'>,
  userId: string,
): Promise<void> {
  const uer = schema.userEntityRoles;
  const [held] = await ctx.tx
    .select({ id: uer.id })
    .from(uer)
    .where(and(eq(uer.userId, userId), inArray(uer.entityId, [...ctx.entityIds])))
    .limit(1);
  if (held === undefined) throw personMissing(userId);
}
