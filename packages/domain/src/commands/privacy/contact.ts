import { PrivacyContactAsRead, PrivacyContactDto, SetPrivacyContactInput } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq, sql } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { assertEntityInScope } from '../imports/shared';

/**
 * `privacy.contact.set` (DP1, point 5): the company's grievance officer as the client names them
 * (name, email, phone), set or changed by the Executive. Until it is set the privacy notice and the
 * landing page show no contact, and the request register tells the Executive it is missing. The
 * audit row records the name and, as the redaction keeps them, the last four characters of the
 * email address and the phone. A contact that a colleague changed since the form was opened
 * (`seen`) is not written over.
 */
export const setPrivacyContact = defineCommand({
  name: 'privacy.contact.set',
  permission: 'privacy.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SetPrivacyContactInput,
  output: PrivacyContactDto,
  auditFields: ['contactName', 'email', 'phone'],
  auditInput: (input) => ({ entityId: input.entityId }),
  async handler(ctx, input) {
    assertEntityInScope(ctx.entityIds, input.entityId);
    const c = schema.privacyContacts;
    // A first contact has no row to lock: two people who name one take turns.
    const turn = `privacy.contact:${String(input.entityId)}`;
    await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${turn}, 0))`);
    const [before] = await ctx.tx
      .select()
      .from(c)
      .where(eq(c.entityId, input.entityId))
      .for('update')
      .limit(1);
    if (input.seen !== undefined) {
      await assertAsRead(ctx, {
        seen: input.seen,
        now: before ?? { name: null, email: null, phone: null },
        dto: PrivacyContactAsRead,
        by: before === undefined ? {} : lastChangeOf([before]),
      });
    }
    const values = { name: input.name, email: input.email, phone: input.phone };
    if (before === undefined) {
      await ctx.tx
        .insert(c)
        .values({ entityId: input.entityId, ...values, createdBy: ctx.principal.id });
    } else {
      await ctx.tx
        .update(c)
        .set({ ...values, updatedBy: ctx.principal.id })
        .where(eq(c.entityId, input.entityId));
    }
    ctx.audit({
      aggregateType: 'privacy_contact',
      aggregateId: String(input.entityId),
      entityId: input.entityId,
      before:
        before === undefined
          ? null
          : { contactName: before.name, email: before.email, phone: before.phone },
      after: { contactName: input.name, email: input.email, phone: input.phone },
    });
    return { entityId: input.entityId, ...values };
  },
});
