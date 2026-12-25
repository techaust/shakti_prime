import { AddContactInput, CustomerChangeDto, DomainError, newId } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { lookUpStops } from '../../messaging/stop-signs';
import { holdFreeNumber, readableAccount, recordEdit } from './customer';

/**
 * `crm.contact.add`: a second person of the customer, so that a son or a manager who answers the
 * phone is not entered as another customer. The customer is one record for the group (ADR 0008):
 * the caller reads it in the page's company, and the policies of `contacts`, `account_contacts` and
 * `contact_phones` ask their `crm.account.write` scope over it, as they do for a new lead. A number
 * of a customer a colleague looks after is refused in the lead form's words, and so is one that a
 * person of this customer already has, since it is that person entered twice. A customer has one
 * owner, whose number the lists show.
 */
export const addContact = defineCommand({
  name: 'crm.contact.add',
  permission: 'crm.account.write',
  minScope: 'own',
  peopleOnly: true,
  input: AddContactInput,
  output: CustomerChangeDto,
  auditFields: ['name', 'contactRole', 'phones', 'preferredLanguage'],
  constraintReasons: { account_contacts_one_owner: 'contact_owner_exists' },
  async handler(ctx, input) {
    const { accountId, entityId, name, role, phone, preferredLanguage } = input;
    await readableAccount(ctx, accountId, entityId);
    if (role === 'owner' && (await hasOwner(ctx, accountId))) {
      throw new DomainError('conflict', 'the customer already has an owner', {
        reason: 'contact_owner_exists',
      });
    }
    await holdFreeNumber(ctx, accountId, phone);
    if (await numberIsHere(ctx, accountId, phone)) {
      throw new DomainError('conflict', 'a person of the customer already has the number', {
        reason: 'phone_already_on_customer',
      });
    }

    const createdBy = ctx.principal.id;
    const contactId = newId();
    // No `returning`: the contact is readable only once it is linked to the customer.
    await ctx.tx
      .insert(schema.contacts)
      .values({ id: contactId, name, preferredLanguage, createdBy });
    await ctx.tx.insert(schema.accountContacts).values({ accountId, contactId, role, createdBy });
    const phoneId = newId();
    await ctx.tx
      .insert(schema.contactPhones)
      .values({ id: phoneId, contactId, e164: phone, isPrimary: true, createdBy });
    const stopped = await lookUpStops(ctx.tx, { phones: [{ id: phoneId, e164: phone }] });

    ctx.audit({
      aggregateType: 'contact',
      aggregateId: contactId,
      entityId,
      after: { name, contactRole: role, phones: [phone], preferredLanguage },
    });
    await recordEdit(ctx, input, 'customer_updated', { contactId, changed: 'contactAdded' });
    return {
      accountId,
      contactId,
      siteId: null,
      updatedAt: ctx.now.toISOString(),
      ...(stopped.size > 0 ? { whatsappStopped: true as const } : {}),
    };
  },
});

async function hasOwner(ctx: CommandContext, accountId: string): Promise<boolean> {
  const ac = schema.accountContacts;
  const rows = await ctx.tx
    .select({ contactId: ac.contactId })
    .from(ac)
    .where(and(eq(ac.accountId, accountId), eq(ac.role, 'owner')))
    .limit(1);
  return rows.length > 0;
}

/** Whether a person of the customer has the number already. */
async function numberIsHere(
  ctx: CommandContext,
  accountId: string,
  phone: string,
): Promise<boolean> {
  const ac = schema.accountContacts;
  const cp = schema.contactPhones;
  const c = schema.contacts;
  const rows = await ctx.tx
    .select({ id: cp.id })
    .from(cp)
    .innerJoin(ac, eq(ac.contactId, cp.contactId))
    .innerJoin(c, eq(c.id, cp.contactId))
    .where(and(eq(ac.accountId, accountId), eq(cp.e164, phone), isNull(c.archivedAt)))
    .limit(1);
  return rows.length > 0;
}
